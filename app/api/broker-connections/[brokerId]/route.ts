
import { authenticateRequest } from "@/lib/server/auth/authenticateRequest";

import {
  archiveBrokerConnection,
  updateBrokerConnection,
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

// ============================================================
// PATCH — EDIT BROKER CONNECTION
// ============================================================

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
  "accountAlias",
  "flexQueryId",
  "flexToken",
  "updateTokenValidity",
  "flexTokenActivatedAt",
  "flexTokenExpiresAt",
  "expectedFlexTokenActivatedAt",
  "expectedFlexTokenExpiresAt",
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

  const flexQueryId = readRequiredString(
    input.flexQueryId,
    128
  );

  if (
    !accountAlias ||
    !flexQueryId ||
    !/^\d{1,32}$/.test(flexQueryId)
  ) {
    return jsonResponse(
      {
        success: false,
        error: "Please provide a valid account alias and Flex Query ID.",
      },
      400
    );
  }

  let flexToken: string | undefined;

  if (
    Object.prototype.hasOwnProperty.call(
      input,
      "flexToken"
    )
  ) {
    if (typeof input.flexToken !== "string") {
      return jsonResponse(
        {
          success: false,
          error: "Invalid Flex token.",
        },
        400
      );
    }

    if (
      input.flexToken.length > 256 ||
      /[\u0000-\u001F\u007F]/u.test(input.flexToken)
    ) {
      return jsonResponse(
        {
          success: false,
          error: "Invalid Flex token.",
        },
        400
      );
    }

    const normalizedToken = input.flexToken.trim();

    if (normalizedToken) {
      flexToken = normalizedToken;
    }
  }

  let updateTokenValidity = false;

  let flexTokenActivatedAt: string | null = null;
  let flexTokenExpiresAt: string | null = null;

  let expectedFlexTokenActivatedAt: string | null = null;
let expectedFlexTokenExpiresAt: string | null = null;

  const hasActivationDate =
    Object.prototype.hasOwnProperty.call(
      input,
      "flexTokenActivatedAt"
    );

  const hasExpirationDate =
    Object.prototype.hasOwnProperty.call(
      input,
      "flexTokenExpiresAt"
    );

  const hasValidityDates =
    hasActivationDate || hasExpirationDate;

  if (
    Object.prototype.hasOwnProperty.call(
      input,
      "updateTokenValidity"
    )
  ) {
    if (typeof input.updateTokenValidity !== "boolean") {
      return jsonResponse(
        {
          success: false,
          error: "Invalid token validity update flag.",
        },
        400
      );
    }

    updateTokenValidity = input.updateTokenValidity;
  }

  if (
  !updateTokenValidity &&
  (
    Object.prototype.hasOwnProperty.call(
      input,
      "expectedFlexTokenActivatedAt"
    ) ||
    Object.prototype.hasOwnProperty.call(
      input,
      "expectedFlexTokenExpiresAt"
    )
  )
) {
  return jsonResponse(
    {
      success: false,
      error: "Expected validity dates are only allowed when updating token validity.",
    },
    400
  );
}

  if (hasValidityDates !== updateTokenValidity) {
    return jsonResponse(
      {
        success: false,
        error: "Token validity fields must be explicitly enabled for updates.",
      },
      400
    );
  }

  if (flexToken && !updateTokenValidity) {
    return jsonResponse(
      {
        success: false,
        error: "A replacement Flex Token requires updated validity information.",
      },
      400
    );
  }

  if (updateTokenValidity) {
    if (!hasActivationDate || !hasExpirationDate) {
      return jsonResponse(
        {
          success: false,
          error: "Both token validity fields are required.",
        },
        400
      );
    }

    const hasExpectedActivationDate =
  Object.prototype.hasOwnProperty.call(
    input,
    "expectedFlexTokenActivatedAt"
  );

const hasExpectedExpirationDate =
  Object.prototype.hasOwnProperty.call(
    input,
    "expectedFlexTokenExpiresAt"
  );

if (!hasExpectedActivationDate || !hasExpectedExpirationDate) {
  return jsonResponse(
    {
      success: false,
      error: "Both expected validity dates are required.",
    },
    400
  );
}

const expectedActivationResult =
  readNullableUtcTimestamp(
    input.expectedFlexTokenActivatedAt
  );

const expectedExpirationResult =
  readNullableUtcTimestamp(
    input.expectedFlexTokenExpiresAt
  );

if (
  !expectedActivationResult.valid ||
  !expectedExpirationResult.valid
) {
  return jsonResponse(
    {
      success: false,
      error: "Invalid expected token validity timestamps.",
    },
    400
  );
}

expectedFlexTokenActivatedAt =
  expectedActivationResult.value;

expectedFlexTokenExpiresAt =
  expectedExpirationResult.value;

if (
  (expectedFlexTokenActivatedAt === null) !==
  (expectedFlexTokenExpiresAt === null)
) {
  return jsonResponse(
    {
      success: false,
      error: "Both expected validity dates must be supplied together.",
    },
    400
  );
}

if (
  expectedFlexTokenActivatedAt !== null &&
  expectedFlexTokenExpiresAt !== null &&
  Date.parse(expectedFlexTokenExpiresAt) <=
    Date.parse(expectedFlexTokenActivatedAt)
) {
  return jsonResponse(
    {
      success: false,
      error: "Expected expiration must be later than activation.",
    },
    400
  );
}

    const activationResult =
      readNullableUtcTimestamp(
        input.flexTokenActivatedAt
      );

    const expirationResult =
      readNullableUtcTimestamp(
        input.flexTokenExpiresAt
      );

    if (!activationResult.valid || !expirationResult.valid) {
      return jsonResponse(
        {
          success: false,
          error: "Invalid token validity timestamps.",
        },
        400
      );
    }

    flexTokenActivatedAt = activationResult.value;
    flexTokenExpiresAt = expirationResult.value;

    if (
      (flexTokenActivatedAt === null) !==
      (flexTokenExpiresAt === null)
    ) {
      return jsonResponse(
        {
          success: false,
          error: "Both validity dates must be supplied together.",
        },
        400
      );
    }

    if (
      flexTokenActivatedAt !== null &&
      flexTokenExpiresAt !== null &&
      Date.parse(flexTokenExpiresAt) <=
        Date.parse(flexTokenActivatedAt)
    ) {
      return jsonResponse(
        {
          success: false,
          error: "Token expiration must be later than activation.",
        },
        400
      );
    }

    if (
      flexToken &&
      (!flexTokenActivatedAt || !flexTokenExpiresAt)
    ) {
      return jsonResponse(
        {
          success: false,
          error: "Replacing a Flex Token requires both validity dates.",
        },
        400
      );
    }
  }

  try {
    const connectionVersion =
await updateBrokerConnection(
  authentication.userId,
  brokerId,
  {
    accountAlias,
    flexQueryId,
    flexToken,
    updateTokenValidity,
    expectedFlexTokenActivatedAt,
    expectedFlexTokenExpiresAt,
    flexTokenActivatedAt,
    flexTokenExpiresAt,
  }
);

    return jsonResponse({
      success: true,
      connectionVersion,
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

    console.error("BROKER CONNECTION UPDATE FAILED.");

    return jsonResponse(
      {
        success: false,
        error: "Unable to update the broker connection.",
      },
      500
    );
  }
}

// ============================================================
// DELETE — ARCHIVE BROKER CONNECTION
// ============================================================

export async function DELETE(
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

  try {
    const connectionVersion =
      await archiveBrokerConnection(
        authentication.userId,
        brokerId
      );

    return jsonResponse({
      success: true,
      archived: true,
      connectionVersion,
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

console.error("BROKER CONNECTION ARCHIVE FAILED.");

    return jsonResponse(
      {
        success: false,
        error: "Unable to archive the broker connection.",
      },
      500
    );
  }
}
