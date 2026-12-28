import { authenticateRequest } from "@/lib/server/auth/authenticateRequest";

import {
  updateBrokerConnectionTokenValidity,
  BrokerConnectionServiceError,
} from "@/lib/server/brokers/brokerConnectionService";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 8 * 1024;

interface RouteContext {
  params: Promise<{
    brokerId: string;
  }>;
}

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

function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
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

function readNullableUtcTimestamp(
  value: unknown
):
  | { valid: true; value: string | null }
  | { valid: false; value: null } {
  if (value === null) {
    return {
      valid: true,
      value: null,
    };
  }

  if (typeof value !== "string") {
    return {
      valid: false,
      value: null,
    };
  }

  const normalized = value.trim();
  const date = new Date(normalized);

  if (
    !normalized ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString() !== normalized
  ) {
    return {
      valid: false,
      value: null,
    };
  }

  return {
    valid: true,
    value: normalized,
  };
}

export async function PATCH(
  request: Request,
  context: RouteContext
) {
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

  const { brokerId } = await context.params;

  if (!isValidUuid(brokerId)) {
    return jsonResponse(
      {
        success: false,
        error: "Invalid broker connection ID.",
      },
      400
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
  "expectedFlexTokenActivatedAt",
  "expectedFlexTokenExpiresAt",
  "flexTokenActivatedAt",
  "flexTokenExpiresAt",
]);

if (
  Object.keys(input).length !== 4 ||
  Object.keys(input).some(
    (key) => !allowedFields.has(key)
  )
) {
  return jsonResponse(
    {
      success: false,
      error: "Invalid token validity fields.",
    },
    400
  );
}

const expectedActivatedAt = readNullableUtcTimestamp(
  input.expectedFlexTokenActivatedAt
);

const expectedExpiresAt = readNullableUtcTimestamp(
  input.expectedFlexTokenExpiresAt
);

const activatedAt = readNullableUtcTimestamp(
  input.flexTokenActivatedAt
);

const expiresAt = readNullableUtcTimestamp(
  input.flexTokenExpiresAt
);

if (
  !expectedActivatedAt.valid ||
  !expectedExpiresAt.valid ||
  !activatedAt.valid ||
  !expiresAt.valid
) {
  return jsonResponse(
    {
      success: false,
      error: "Please provide valid UTC timestamps.",
    },
    400
  );
}

// Expected dates must be supplied as a pair.
if (
  (expectedActivatedAt.value === null) !==
  (expectedExpiresAt.value === null)
) {
  return jsonResponse(
    {
      success: false,
      error: "Both expected validity dates must be supplied together.",
    },
    400
  );
}

// New dates must also be supplied as a pair.
if (
  (activatedAt.value === null) !==
  (expiresAt.value === null)
) {
  return jsonResponse(
    {
      success: false,
      error: "Both validity dates must be supplied together.",
    },
    400
  );
}

// Validate the expected date range.
if (
  expectedActivatedAt.value !== null &&
  expectedExpiresAt.value !== null &&
  Date.parse(expectedExpiresAt.value) <=
    Date.parse(expectedActivatedAt.value)
) {
  return jsonResponse(
    {
      success: false,
      error: "Expected expiration must be later than activation.",
    },
    400
  );
}

// Validate the new date range.
if (
  activatedAt.value !== null &&
  expiresAt.value !== null &&
  Date.parse(expiresAt.value) <=
    Date.parse(activatedAt.value)
) {
  return jsonResponse(
    {
      success: false,
      error: "Expiration must be later than activation.",
    },
    400
  );
}

  try {
await updateBrokerConnectionTokenValidity(
  authentication.userId,
  brokerId,
  {
    expectedFlexTokenActivatedAt:
      expectedActivatedAt.value,
    expectedFlexTokenExpiresAt:
      expectedExpiresAt.value,
    flexTokenActivatedAt: activatedAt.value,
    flexTokenExpiresAt: expiresAt.value,
  }
);

    return jsonResponse({
      success: true,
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

    console.error(
      "BROKER TOKEN VALIDITY UPDATE FAILED."
    );

    return jsonResponse(
      {
        success: false,
        error: "Unable to update token validity information.",
      },
      500
    );
  }
}