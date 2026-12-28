
import { authenticateRequest } from "@/lib/server/auth/authenticateRequest";

import {
  createOrRestoreBrokerConnection,
  BrokerConnectionServiceError,
} from "@/lib/server/brokers/brokerConnectionService";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 8 * 1024;

function jsonResponse(
  data: Record<string, unknown>,
  status = 200
) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function readJsonBody(
  request: Request
): Promise<
  | { success: true; body: unknown }
  | { success: false; status: 400 | 413 }
> {
  const reader = request.body?.getReader();

  if (!reader) {
    return { success: false, status: 400 };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel();

        return { success: false, status: 413 };
      }

      chunks.push(value);
    }

    const bodyBytes = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      bodyBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const bodyText = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(bodyBytes);

    return {
      success: true,
      body: JSON.parse(bodyText) as unknown,
    };
  } catch {
    return { success: false, status: 400 };
  }
}

function readRequiredString(
  value: unknown,
  maxLength: number
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();

  if (
    !normalized ||
    normalized.length > maxLength ||
    /[\u0000-\u001F\u007F]/u.test(normalized)
  ) {
    return null;
  }

  return normalized;
}

function readRequiredUtcTimestamp(
  value: unknown
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  const date = new Date(normalized);

  if (
    !normalized ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString() !== normalized
  ) {
    return null;
  }

  return normalized;
}

export async function POST(request: Request) {
  const authentication = await authenticateRequest(request);

  if (!authentication.ok) {
    return jsonResponse(
      {
        success: false,
        error: authentication.error,
      },
      authentication.status
    );
  }

  const parsedBody = await readJsonBody(request);

  if (!parsedBody.success) {
    return jsonResponse(
      {
        success: false,
        error:
          parsedBody.status === 413
            ? "Request body is too large."
            : "Invalid request body.",
      },
      parsedBody.status
    );
  }

  const body = parsedBody.body;

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return jsonResponse(
      {
        success: false,
        error: "Invalid request body.",
      },
      400
    );
  }

  const input = body as Record<string, unknown>;

const allowedFields = new Set([
  "accountAlias",
  "brokerAccountId",
  "flexQueryId",
  "flexToken",
  "flexTokenActivatedAt",
  "flexTokenExpiresAt",
]);

  if (
    Object.keys(input).some(
      (key) => !allowedFields.has(key)
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error: "Unexpected request fields.",
      },
      400
    );
  }

  const accountAlias = readRequiredString(
    input.accountAlias,
    100
  );

  const brokerAccountId = readRequiredString(
    input.brokerAccountId,
    128
  );

  const flexQueryId = readRequiredString(
    input.flexQueryId,
    128
  );

  const flexToken = readRequiredString(
    input.flexToken,
    256
  );

  const flexTokenActivatedAt =
  readRequiredUtcTimestamp(
    input.flexTokenActivatedAt
  );

const flexTokenExpiresAt =
  readRequiredUtcTimestamp(
    input.flexTokenExpiresAt
  );

if (
  !flexTokenActivatedAt ||
  !flexTokenExpiresAt ||
  Date.parse(flexTokenExpiresAt) <=
    Date.parse(flexTokenActivatedAt)
) {
  return jsonResponse(
    {
      success: false,
      error: "Please provide valid token activation and expiration dates.",
    },
    400
  );
}

if (
  !accountAlias ||
  !brokerAccountId ||
  !flexQueryId ||
  !/^\d{1,32}$/.test(flexQueryId) ||
  !flexToken
) {
    return jsonResponse(
      {
        success: false,
        error: "Please provide valid broker account details and credentials.",
      },
      400
    );
  }

  try {
    const brokerConnectionId =
      await createOrRestoreBrokerConnection(
        authentication.userId,
{
  accountAlias,
  brokerAccountId,
  flexQueryId,
  flexToken,
  flexTokenActivatedAt,
  flexTokenExpiresAt,
}
      );

    return jsonResponse({
      success: true,
      brokerConnectionId,
    });
  } catch (error) {
    if (error instanceof BrokerConnectionServiceError) {
      return jsonResponse(
        {
          success: false,
          error: error.message,
        },
        error.status
      );
    }

console.error("BROKER CONNECTION CREATE/RESTORE FAILED.");

    return jsonResponse(
      {
        success: false,
        error: "Unable to save the broker connection.",
      },
      500
    );
  }
}
