
import {
  fetchFlex,
} from "@/lib/server/brokers/ibkr/fetchFlex";

import {
  updateSyncStatus,
} from "@/lib/server/sync/updateSyncStatus";

type BrokerSyncRecord = Parameters<typeof fetchFlex>[0] & {
  broker: string;
  account_alias: string | null;
};

export async function syncBroker(
  broker: BrokerSyncRecord
) {
  const {
    id: brokerId,
    user_id: userId,
    connection_version: connectionVersion,
    broker_account_id: brokerAccountId,
    account_alias: accountAlias,
  } = broker;

  console.log(
    "SYNCING BROKER:",
    accountAlias
  );

  if (broker.broker !== "IBKR") {
    return {
      success: false,
      brokerId,
      brokerAccountId,
      accountAlias,
      error: `Unsupported broker: ${broker.broker}`,
    };
  }

  let result: Awaited<ReturnType<typeof fetchFlex>>;

  // ----------------------------------------------------------
  // 1. FETCH AND REPLACE EXECUTIONS
  // ----------------------------------------------------------

  try {
    result = await fetchFlex(broker);
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : "Broker sync failed";

    console.error(
      "BROKER SYNC FAILED:",
      accountAlias,
      brokerAccountId,
      error
    );

    // A stale sync must not overwrite the status of a newer
    // connection version or an archived connection.
    try {
      const statusUpdated = await updateSyncStatus(
        brokerId,
        userId,
        connectionVersion,
        0,
        "error",
        errorMessage
      );

      if (!statusUpdated) {
        console.info(
          "SKIPPED STALE BROKER ERROR STATUS UPDATE:",
          brokerId
        );
      }
    } catch (statusError) {
      console.error(
        "FAILED TO RECORD BROKER SYNC ERROR:",
        brokerId,
        statusError
      );
    }

    return {
      success: false,
      brokerId,
      brokerAccountId,
      accountAlias,
      error: errorMessage,
    };
  }

  // ----------------------------------------------------------
  // 2. RECORD SUCCESS STATUS
  // ----------------------------------------------------------

  try {
    const statusUpdated = await updateSyncStatus(
      brokerId,
      userId,
      connectionVersion,
      result.executionCount,
      "success",
      null
    );

    if (!statusUpdated) {
      console.info(
        "SKIPPED STALE BROKER SUCCESS STATUS UPDATE:",
        brokerId
      );
    }
  } catch (statusError) {
    // Execution replacement has already completed. A status
    // write failure must not misreport the execution sync itself.
    console.error(
      "FAILED TO RECORD BROKER SYNC SUCCESS:",
      brokerId,
      statusError
    );
  }

  console.log(
    "FETCH RESULT:",
    result
  );

  return {
    success: true,
    brokerId,
    brokerAccountId,
    accountAlias,
  };
}
