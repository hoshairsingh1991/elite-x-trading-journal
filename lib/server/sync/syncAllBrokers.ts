
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";

import { syncBroker } from "@/lib/server/sync/syncBroker";

export async function syncAllBrokers() {
  const { data: brokers, error } = await supabaseAdmin
    .from("broker_connections")
    .select(`
      id,
      user_id,
      broker,
      account_alias,
      broker_account_id,
      flex_query_id,
      flex_token,
      connection_version
    `)
    .eq("is_active", true)
    .is("deleted_at", null);

  if (error) {
    console.error(
      "FAILED TO LOAD ACTIVE BROKERS:",
      error
    );

    throw error;
  }

  const results = [];

  for (const broker of brokers ?? []) {
    const result = await syncBroker(broker);

    results.push(result);

    // IBKR Flex rate-limit protection.
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 3000);
    });
  }

  return results;
}
