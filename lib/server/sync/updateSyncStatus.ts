
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";

type SyncStatus = "success" | "error";

export async function updateSyncStatus(
  brokerId: string,
  userId: string,
  connectionVersion: number,
  executionCount: number,
  status: SyncStatus,
  errorMessage: string | null = null
): Promise<boolean> {
  if (!brokerId.trim()) {
    throw new Error("Broker connection ID is required.");
  }

  if (!userId.trim()) {
    throw new Error("User ID is required.");
  }

  if (
    !Number.isSafeInteger(connectionVersion) ||
    connectionVersion < 1
  ) {
    throw new Error("Invalid broker connection version.");
  }

  if (
    !Number.isSafeInteger(executionCount) ||
    executionCount < 0
  ) {
    throw new Error("Invalid execution count.");
  }

  const normalizedErrorMessage =
    status === "error"
      ? (errorMessage?.trim().slice(0, 500) ||
          "Broker sync failed")
      : null;

  const { data, error } = await supabaseAdmin
    .from("broker_connections")
    .update({
      last_sync_at: new Date().toISOString(),
      last_sync_status: status,
      last_sync_error: normalizedErrorMessage,
      last_sync_execution_count: executionCount,
    })
    .eq("id", brokerId)
    .eq("user_id", userId)
    .eq("connection_version", connectionVersion)
    .eq("is_active", true)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error(
      "FAILED TO UPDATE SYNC STATUS:",
      error
    );

    throw error;
  }

  if (!data) {
    console.info(
      "SYNC STATUS UPDATE SKIPPED: connection is archived, changed, or no longer owned by this user.",
      brokerId
    );

    return false;
  }

  console.log("SYNC STATUS UPDATED:", status);

  return true;
}
