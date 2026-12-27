import {
  createClient,
} from "@supabase/supabase-js";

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

export const runtime = "nodejs";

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
    // VALIDATE AUTHORIZATION HEADER
    // =========================================

    const authHeader =
      request.headers.get("authorization");

    const bearerMatch =
      authHeader?.match(/^Bearer\s+(\S+)$/i);

    if (!bearerMatch) {

      return jsonResponse(
        {
          success: false,
          error: "Unauthorized",
        },
        401
      );

    }

    const accessToken = bearerMatch[1];

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const supabaseAnonKey =
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {

      return jsonResponse(
        {
          success: false,
          error: "Authentication service is unavailable.",
        },
        500
      );

    }

    const supabase = createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      }
    );

    const {
      data: {
        user,
      },
      error: authError,
    } = await supabase.auth.getUser(
      accessToken
    );

    if (authError || !user) {

      return jsonResponse(
        {
          success: false,
          error: "Unauthorized",
        },
        401
      );

    }

    // =========================================
    // VALIDATE REQUEST BODY
    // =========================================

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return jsonResponse(
        {
          success: false,
          error: "Invalid request body.",
        },
        400
      );
    }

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
        input.brokerId !== null &&
        typeof input.brokerId !== "string"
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
      brokerId.length > 128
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

    if (brokerId) {

      // -----------------------------------------
      // EDIT MODE: VERIFY BROKER OWNERSHIP
      // -----------------------------------------

      const {
        data: broker,
        error: brokerError,
      } = await supabaseAdmin
        .from("broker_connections")
        .select(
          "id, user_id, flex_token"
        )
        .eq(
          "id",
          brokerId
        )
        .eq(
          "user_id",
          user.id
        )
        .single();

      if (brokerError || !broker) {

        return jsonResponse(
          {
            success: false,
            error: "Broker connection not found.",
          },
          404
        );

      }

      // Use the saved credential only when a
      // replacement token was not supplied.

    if (!hasSuppliedFlexToken) {
  flexToken = broker.flex_token ?? "";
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
          error.stage === "send_request" &&
          (
            errorCode === "1012" ||
            errorCode === "1015"
          );

        const queryRejected =
  error.stage === "send_request" &&
  errorCode === "1014";

const accountRejected =
  error.stage === "send_request" &&
  errorCode === "1016";

const sendRequestSucceeded =
  error.stage === "get_statement";

        return jsonResponse(
          {
            success: false,

            error: error.message,

diagnostics: {
  flexToken: {
    status: sendRequestSucceeded
      ? "passed"
      : tokenRejected
        ? "failed"
        : "not_verified",

    message: sendRequestSucceeded
      ? "IBKR accepted the Flex Web Service credentials."
      : tokenRejected
        ? "IBKR rejected the Flex Web Service token."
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