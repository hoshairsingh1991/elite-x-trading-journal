import "server-only";

import { supabaseAdmin } from "@/lib/server/supabaseAdmin";

export class BrokerConnectionServiceError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "BrokerConnectionServiceError";
  }
}

interface TokenValidityInput {
  flexTokenActivatedAt: string | null;
  flexTokenExpiresAt: string | null;
}

interface TokenValidityUpdateInput extends TokenValidityInput {
  expectedFlexTokenActivatedAt: string | null;
  expectedFlexTokenExpiresAt: string | null;
}

interface CreateBrokerConnectionInput
  extends TokenValidityInput {
  accountAlias: string;
  brokerAccountId: string;
  flexQueryId: string;
  flexToken: string;
}

interface UpdateBrokerConnectionInput
  extends TokenValidityInput {
  accountAlias: string;
  flexQueryId: string;
  flexToken?: string;
  updateTokenValidity: boolean;
  expectedFlexTokenActivatedAt: string | null;
  expectedFlexTokenExpiresAt: string | null;
}

function handleRpcError(
  operation: string,
  error: {
    code?: string;
  }
): never {
  switch (error.code) {
    case "23505":
      throw new BrokerConnectionServiceError(
        "This broker account is already connected.",
        409
      );

case "P0001":
  throw new BrokerConnectionServiceError(
    "Broker connection has changed. Refresh and try again.",
    409
  );

    case "P0002":
      throw new BrokerConnectionServiceError(
        "Broker connection was not found.",
        404
      );

    case "22023":
    case "22P02":
      throw new BrokerConnectionServiceError(
        "Invalid broker connection information.",
        400
      );

    default:
      console.error(
        `BROKER CONNECTION ${operation} FAILED:`,
        {
          code: error.code ?? "UNKNOWN",
        }
      );

      throw new BrokerConnectionServiceError(
        "Unable to complete the broker connection operation.",
        500
      );
  }
}

// ============================================================
// CREATE OR RESTORE
// ============================================================

export async function createOrRestoreBrokerConnection(
  userId: string,
  input: CreateBrokerConnectionInput
): Promise<string> {
  const { data, error } = await supabaseAdmin.rpc(
    "create_or_restore_broker_connection",
    {
      p_user_id: userId,
      p_broker: "IBKR",
      p_account_alias: input.accountAlias,
      p_broker_account_id: input.brokerAccountId,
      p_flex_query_id: input.flexQueryId,
      p_flex_token: input.flexToken,
      p_flex_token_activated_at:
        input.flexTokenActivatedAt,
      p_flex_token_expires_at:
        input.flexTokenExpiresAt,
    }
  );

  if (error) {
    handleRpcError("CREATE/RESTORE", error);
  }

  if (typeof data !== "string" || !data) {
    throw new BrokerConnectionServiceError(
      "Broker connection was not created successfully.",
      500
    );
  }

  return data;
}

// ============================================================
// UPDATE BROKER CONFIGURATION
// ============================================================

export async function updateBrokerConnection(
  userId: string,
  brokerConnectionId: string,
  input: UpdateBrokerConnectionInput
): Promise<number> {
  const replaceFlexToken =
    typeof input.flexToken === "string" &&
    input.flexToken.trim().length > 0;

  const { data, error } = await supabaseAdmin.rpc(
    "update_broker_connection",
    {
      p_user_id: userId,
      p_broker_connection_id: brokerConnectionId,
      p_account_alias: input.accountAlias,
      p_flex_query_id: input.flexQueryId,
      p_replace_flex_token: replaceFlexToken,
      p_flex_token: replaceFlexToken
        ? input.flexToken!.trim()
        : null,
      p_expected_flex_token_activated_at:
        input.expectedFlexTokenActivatedAt,
      p_expected_flex_token_expires_at:
        input.expectedFlexTokenExpiresAt,
      p_update_token_validity:
        input.updateTokenValidity,
      p_flex_token_activated_at:
        input.updateTokenValidity
          ? input.flexTokenActivatedAt
          : null,
      p_flex_token_expires_at:
        input.updateTokenValidity
          ? input.flexTokenExpiresAt
          : null,
    }
  );

  if (error) {
    handleRpcError("UPDATE", error);
  }

  if (
    typeof data !== "number" ||
    !Number.isSafeInteger(data) ||
    data < 1
  ) {
    throw new BrokerConnectionServiceError(
      "Broker connection was not updated successfully.",
      500
    );
  }

  return data;
}

// ============================================================
// UPDATE TOKEN VALIDITY ONLY
//
// Does not increment connection_version.
// Does not modify credentials or sync metadata.
// ============================================================

export async function updateBrokerConnectionTokenValidity(
  userId: string,
  brokerConnectionId: string,
  input: TokenValidityUpdateInput
): Promise<void> {
const { data, error } = await supabaseAdmin.rpc(
  "update_broker_connection_token_validity",
  {
    p_user_id: userId,
    p_broker_connection_id: brokerConnectionId,
    p_expected_flex_token_activated_at:
      input.expectedFlexTokenActivatedAt,
    p_expected_flex_token_expires_at:
      input.expectedFlexTokenExpiresAt,
    p_flex_token_activated_at:
      input.flexTokenActivatedAt,
    p_flex_token_expires_at:
      input.flexTokenExpiresAt,
  }
);

  if (error) {
    handleRpcError("TOKEN VALIDITY UPDATE", error);
  }

  if (data !== true) {
    throw new BrokerConnectionServiceError(
      "Token validity information was not updated successfully.",
      500
    );
  }
}

// ============================================================
// SET TOKEN VERIFICATION STATUS
//
// Uses the expected connection version to prevent stale
// Test Connection requests from verifying newer credentials.
// ============================================================

export async function setBrokerConnectionTokenVerification(
  userId: string,
  brokerConnectionId: string,
  expectedConnectionVersion: number,
  verified: boolean
): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc(
    "set_broker_connection_token_verification",
    {
      p_user_id: userId,
      p_broker_connection_id: brokerConnectionId,
      p_expected_connection_version: expectedConnectionVersion,
      p_verified: verified,
    }
  );

  if (error) {
    handleRpcError("TOKEN VERIFICATION", error);
  }

  if (typeof data !== "boolean") {
    throw new BrokerConnectionServiceError(
      "Token verification status was not updated successfully.",
      500
    );
  }

  return data;
}

// ============================================================
// ARCHIVE
// ============================================================

export async function archiveBrokerConnection(
  userId: string,
  brokerConnectionId: string
): Promise<number> {
  const { data, error } = await supabaseAdmin.rpc(
    "archive_broker_connection",
    {
      p_user_id: userId,
      p_broker_connection_id: brokerConnectionId,
    }
  );

  if (error) {
    handleRpcError("ARCHIVE", error);
  }

  if (
    typeof data !== "number" ||
    !Number.isSafeInteger(data) ||
    data < 1
  ) {
    throw new BrokerConnectionServiceError(
      "Broker connection was not archived successfully.",
      500
    );
  }

  return data;
}