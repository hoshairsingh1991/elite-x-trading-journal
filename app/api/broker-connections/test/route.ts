import {
  authenticateRequest,
} from "@/lib/server/auth/authenticateRequest";

import {
  inspectFlexReport,
} from "@/lib/server/brokers/ibkr/inspectFlexReport";

import {
  supabaseAdmin,
} from "@/lib/server/supabaseAdmin";

import {
  fetchFlexStatement,
  FlexStatementError,
} from "@/lib/server/brokers/ibkr/fetchFlexStatement";

import {
  setBrokerConnectionTokenVerification,
} from "@/lib/server/brokers/brokerConnectionService";

export const runtime = "nodejs";

const MAX_REQUEST_BODY_BYTES = 8 * 1024;

type JsonBodyResult =
  | {
      ok: true;
      value: unknown;
    }
  | {
      ok: false;
      reason: "too_large" | "invalid";
    };

async function readJsonBody(
  request: Request
): Promise<JsonBodyResult> {
  const contentLength =
    request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return {
        ok: false,
        reason: "invalid",
      };
    }

    if (Number(contentLength) > MAX_REQUEST_BODY_BYTES) {
      return {
        ok: false,
        reason: "too_large",
      };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      reason: "invalid",
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];

  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > MAX_REQUEST_BODY_BYTES) {
        await reader.cancel();

        return {
          ok: false,
          reason: "too_large",
        };
      }

      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      reason: "invalid",
    };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);

  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const decoded = new TextDecoder(
      "utf-8",
      { fatal: true }
    ).decode(bytes);

    return {
      ok: true,
      value: JSON.parse(decoded),
    };
  } catch {
    return {
      ok: false,
      reason: "invalid",
    };
  }
}

// =================================================
// RESPONSE HELPERS
// =================================================

function jsonResponse(
  data: Record<string, unknown>,
  status = 200
) {
  return Response.json(
    data,
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}


// =================================================
// AUTHENTICATE USER
// =================================================

export async function POST(
  request: Request
) {

  try {

    // =========================================
    // AUTHENTICATE REQUEST
    // =========================================

    const auth =
      await authenticateRequest(request);

    if (!auth.ok) {
      return jsonResponse(
        {
          success: false,
          error: auth.error,
        },
        auth.status
      );
    }

    // =========================================
    // VALIDATE REQUEST BODY
    // =========================================

    const bodyResult = await readJsonBody(request);

    if (!bodyResult.ok) {
      return jsonResponse(
        {
          success: false,
          error:
            bodyResult.reason === "too_large"
              ? "Request body is too large."
              : "Invalid request body.",
        },
        bodyResult.reason === "too_large" ? 413 : 400
      );
    }

    const body = bodyResult.value;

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

    const input =
      body as Record<string, unknown>;

          const allowedFields = new Set([
      "brokerId",
      "brokerAccountId",
      "queryId",
      "flexToken",
    ]);

    const hasUnexpectedFields =
      Object.keys(input).some(
        (field) => !allowedFields.has(field)
      );

    if (hasUnexpectedFields) {
      return jsonResponse(
        {
          success: false,
          error: "Invalid request fields.",
        },
        400
      );
    }

    const brokerId =
      typeof input.brokerId === "string"
        ? input.brokerId.trim()
        : "";

    const brokerAccountId =
      typeof input.brokerAccountId === "string"
        ? input.brokerAccountId.trim()
        : "";

    const queryId =
      typeof input.queryId === "string"
        ? input.queryId.trim()
        : "";

   const hasSuppliedFlexToken =
  Object.prototype.hasOwnProperty.call(
    input,
    "flexToken"
  );

const suppliedFlexToken =
  typeof input.flexToken === "string"
    ? input.flexToken.trim()
    : "";

    if (
      (
  input.brokerId !== undefined &&
  (
    typeof input.brokerId !== "string" ||
    !input.brokerId.trim()
  )
) ||
      (
        input.flexToken !== undefined &&
        typeof input.flexToken !== "string"
      )
    ) {

      return jsonResponse(
        {
          success: false,
          error: "Invalid request fields.",
        },
        400
      );

    }

    if (
  hasSuppliedFlexToken &&
  !suppliedFlexToken
) {
  return jsonResponse(
    {
      success: false,
      error: "A non-empty Flex Web Service token is required.",
    },
    400
  );
}

    if (
      !brokerAccountId ||
      brokerAccountId.length > 64 ||
      /[\u0000-\u001F]/.test(brokerAccountId)
    ) {

      return jsonResponse(
        {
          success: false,
          error: "A valid broker account ID is required.",
        },
        400
      );

    }

    if (
      !/^\d{1,32}$/.test(queryId)
    ) {

      return jsonResponse(
        {
          success: false,
          error: "A valid numeric Flex Query ID is required.",
        },
        400
      );

    }

if (
  brokerId &&
  !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    brokerId
  )
) {
  return jsonResponse(
    {
      success: false,
      error: "Invalid broker connection ID.",
    },
    400
  );
}

    if (
      suppliedFlexToken &&
      (
        suppliedFlexToken.length > 256 ||
        /[\u0000-\u001F]/.test(suppliedFlexToken)
      )
    ) {

      return jsonResponse(
        {
          success: false,
          error: "Invalid Flex Web Service token.",
        },
        400
      );

    }

    // =========================================
    // RESOLVE FLEX TOKEN
    // =========================================

    let flexToken = suppliedFlexToken;

let verificationConnectionVersion: number | null = null;
let shouldPersistVerification = false;

    if (brokerId) {

      // -----------------------------------------
      // EDIT MODE: VERIFY BROKER OWNERSHIP
      // AND CONNECTION LIFECYCLE
      // -----------------------------------------

      const {
        data: broker,
        error: brokerError,
      } = await supabaseAdmin
        .from("broker_connections")
        .select(
  "id, broker_account_id, is_active, flex_query_id, connection_version"
)
        .eq("id", brokerId)
        .eq("user_id", auth.userId)
        .is("deleted_at", null)
        .maybeSingle();

      if (brokerError) {
        console.error(
          "BROKER CONNECTION LOOKUP FAILED:",
          brokerError.code
        );

        return jsonResponse(
          {
            success: false,
            error: "Unable to verify broker connection.",
          },
          500
        );
      }

      if (!broker) {
        return jsonResponse(
          {
            success: false,
            error: "Broker connection not found.",
          },
          404
        );
      }

      // Broker account identity is immutable.
      // Always verify it against the persisted record.

      if (
        brokerAccountId !== broker.broker_account_id
      ) {
        return jsonResponse(
          {
            success: false,
            error: "Broker account ID does not match the selected connection.",
          },
          400
        );
      }

if (
  typeof broker.connection_version !== "number" ||
  !Number.isSafeInteger(broker.connection_version) ||
  broker.connection_version < 1
) {
  return jsonResponse(
    {
      success: false,
      error: "Unable to verify the broker connection version.",
    },
    500
  );
}

verificationConnectionVersion =
  broker.connection_version;

shouldPersistVerification =
  !hasSuppliedFlexToken &&
  queryId === broker.flex_query_id;

      // Use explicitly supplied replacement credentials
      // when provided. This also permits testing new
      // credentials for an inactive, non-archived account.

      if (!hasSuppliedFlexToken) {

        // Never retrieve stored credentials from
        // an inactive connection.

        if (broker.is_active !== true) {
          return jsonResponse(
            {
              success: false,
              error: "Inactive broker connections cannot use stored credentials for testing.",
            },
            409
          );
        }

        // Retrieve the saved token only while the
        // connection remains active and non-archived.

        const {
          data: savedCredential,
          error: credentialError,
        } = await supabaseAdmin
          .from("broker_connections")
          .select("flex_token, connection_version")
          .eq("id", brokerId)
          .eq("user_id", auth.userId)
          .eq("is_active", true)
          .is("deleted_at", null)
          .maybeSingle();

        if (credentialError) {
          console.error(
            "BROKER CREDENTIAL LOOKUP FAILED:",
            credentialError.code
          );

          return jsonResponse(
            {
              success: false,
              error: "Unable to retrieve broker credentials.",
            },
            500
          );
        }

if (!savedCredential) {
  return jsonResponse(
    {
      success: false,
      error: "Broker connection is no longer active.",
    },
    409
  );
}

if (
  savedCredential.connection_version !==
  verificationConnectionVersion
) {
  return jsonResponse(
    {
      success: false,
      error: "Broker connection changed. Refresh and try again.",
    },
    409
  );
}

        flexToken = savedCredential.flex_token ?? "";
      }
    }


    // -----------------------------------------
    // ADD MODE OR MISSING SAVED TOKEN
    // -----------------------------------------

    if (!flexToken) {

      return jsonResponse(
        {
          success: false,
          error: "A Flex Web Service token is required.",
        },
        400
      );

    }

    // =========================================
    // REQUEST FLEX STATEMENT
    // =========================================

    let statement: string;

    try {

      statement = await fetchFlexStatement({
        flex_token: flexToken,
        flex_query_id: queryId,
      });

    } catch (error) {

      if (error instanceof FlexStatementError) {

        const errorCode =
          error.ibkrErrorCode;

const tokenRejected =
  errorCode === "1012" ||
  errorCode === "1015";

        const queryRejected =
  error.stage === "send_request" &&
  errorCode === "1014";

const accountRejected =
  error.stage === "send_request" &&
  errorCode === "1016";

const sendRequestSucceeded =
  error.stage === "get_statement";

  // Persist credential verification when IBKR accepted
// the initial request but statement retrieval failed.
if (
  shouldPersistVerification &&
  verificationConnectionVersion !== null &&
  sendRequestSucceeded &&
  !tokenRejected &&
  !queryRejected
) {
  const verificationUpdated =
    await setBrokerConnectionTokenVerification(
      auth.userId,
      brokerId,
      verificationConnectionVersion,
      true
    );

  if (!verificationUpdated) {
    return jsonResponse(
      {
        success: false,
        error: "Broker connection changed while the test was running. Refresh and try again.",
      },
      409
    );
  }
}

// Clear previous verification only when IBKR explicitly
// rejects the saved token or saved Flex Query.
if (
  shouldPersistVerification &&
  verificationConnectionVersion !== null &&
  (tokenRejected || queryRejected)
) {
  const verificationUpdated =
    await setBrokerConnectionTokenVerification(
      auth.userId,
      brokerId,
      verificationConnectionVersion,
      false
    );

  if (!verificationUpdated) {
    return jsonResponse(
      {
        success: false,
        error: "Broker connection changed while the test was running. Refresh and try again.",
      },
      409
    );
  }
}

        return jsonResponse(
          {
            success: false,

            error: error.message,

diagnostics: {
flexToken: {
  status: tokenRejected
    ? "failed"
    : sendRequestSucceeded
      ? "passed"
      : "not_verified",

  message: tokenRejected
    ? "IBKR rejected the Flex Web Service token."
    : sendRequestSucceeded
      ? "IBKR accepted the Flex Web Service credentials."
      : "Token validation could not be confirmed.",
},

  flexQuery: {
    status: sendRequestSucceeded
      ? "passed"
      : queryRejected
        ? "failed"
        : "not_verified",

    message: sendRequestSucceeded
      ? "IBKR accepted the Flex Query."
      : queryRejected
        ? "IBKR rejected the Flex Query ID."
        : "Query validation could not be confirmed.",
  },

  dataRetrieval: {
    status: "failed",
    message: error.message,
  },

  ...(accountRejected
    ? {
        accountVerification: {
          status: "failed",
          message:
            "IBKR rejected the account associated with this Flex request.",
        },
      }
    : {}),
},

          },
errorCode === "1012" ||
errorCode === "1014" ||
errorCode === "1015" ||
errorCode === "1016"
  ? 422
  : 502
        );

      }

      throw error;

    }

    // =========================================
    // PERSIST SUCCESSFUL TOKEN VERIFICATION
    // =========================================

    if (
      shouldPersistVerification &&
      verificationConnectionVersion !== null
    ) {
      const verificationUpdated =
        await setBrokerConnectionTokenVerification(
          auth.userId,
          brokerId,
          verificationConnectionVersion,
          true
        );

      if (!verificationUpdated) {
        return jsonResponse(
          {
            success: false,
            error: "Broker connection changed while the test was running. Refresh and try again.",
          },
          409
        );
      }
    }

    // =========================================
    // VALIDATE CSV REPORT
    // =========================================

    const inspection =
      inspectFlexReport(
        statement,
        brokerAccountId
      );

    const diagnostics = {
      flexToken: {
        status: "passed",
        message:
          "IBKR accepted the Flex Web Service credentials.",
      },

      flexQuery: {
        status: "passed",
        message:
          "IBKR accepted the Flex Query.",
      },

      dataRetrieval: {
        status: inspection.valid
          ? "passed"
          : "failed",

        message: inspection.message,
      },

      accountVerification: {
        status: inspection.accountStatus,
        message: inspection.accountMessage,
      },
    };

    if (
      !inspection.valid ||
      inspection.accountStatus === "failed"
    ) {

      return jsonResponse(
        {
          success: false,
          error: inspection.message,
          diagnostics,
        },
        422
      );

    }

    // =========================================
    // SUCCESS
    // =========================================

    return jsonResponse({
      success: true,

      diagnostics,

      message:
        "IBKR Flex connection test completed successfully.",
    });

  } catch (error) {

    // Never log request bodies, tokens,
    // credential-bearing URLs, or raw reports.

    console.error(
      "IBKR TEST CONNECTION ROUTE FAILED:",
      error instanceof Error
        ? error.name
        : "Unknown error"
    );

    return jsonResponse(
      {
        success: false,
        error:
          "An unexpected error occurred while testing the IBKR connection.",
      },
      500
    );

  }

}