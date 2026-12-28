import {
  authenticateRequest,
} from "@/lib/server/auth/authenticateRequest";

import {
  supabaseAdmin,
} from "@/lib/server/supabaseAdmin";

// =============================================
// ROUTE CONFIGURATION
// =============================================

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// =============================================
// RESPONSE HELPER
// =============================================

function jsonResponse(
  data: Record<string, unknown>,
  status = 200
): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Pragma": "no-cache",
      "Expires": "0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// =============================================
// GET FLEX TOKEN
// =============================================

export async function GET(
  request: Request,
  context: {
    params: Promise<{
      brokerId: string;
    }>;
  }
): Promise<Response> {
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
    // VALIDATE BROKER ID
    // =========================================

    const { brokerId } = await context.params;

    const isValidUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        brokerId
      );

    if (!isValidUuid) {
      return jsonResponse(
        {
          success: false,
          error: "Invalid broker connection ID.",
        },
        400
      );
    }

    // =========================================
    // LOAD USER-OWNED BROKER CREDENTIAL
    // =========================================

    const {
      data: broker,
      error: brokerError,
    } = await supabaseAdmin
      .from("broker_connections")
      .select("flex_token")
      .eq("id", brokerId)
      .eq("user_id", auth.userId)
      .is("deleted_at", null)
      .maybeSingle();

    if (brokerError) {
      console.error(
        "FLEX TOKEN DATABASE LOOKUP FAILED:",
        brokerError.code
      );

      return jsonResponse(
        {
          success: false,
          error: "Unable to retrieve Flex Token.",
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

    // =========================================
    // RETURN TOKEN
    // =========================================

    return jsonResponse({
      success: true,
      flexToken: broker.flex_token ?? "",
    });

  } catch {
    console.error(
      "FLEX TOKEN RETRIEVAL FAILED."
    );

    return jsonResponse(
      {
        success: false,
        error: "Failed to retrieve Flex Token.",
      },
      500
    );
  }
}