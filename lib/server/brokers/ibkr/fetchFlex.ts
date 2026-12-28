
import {
  fetchFlexStatement,
} from "@/lib/server/brokers/ibkr/fetchFlexStatement";

import {
  parseIBKRCsv,
} from "@/lib/parsers/ibkrParser";

import {
  replaceBrokerExecutionsAtomically,
} from "@/lib/server/sync/replaceBrokerExecutionsAtomically";

interface BrokerConnectionForSync {
  id: string;
  user_id: string;
  broker_account_id: string | null;
  flex_query_id: string;
  flex_token: string;
  connection_version: number;
}

export async function fetchFlex(
  broker: BrokerConnectionForSync
) {
  // Capture an immutable snapshot before starting the IBKR request.
  // Any subsequent credential edit or archive increments the
  // database connection version and invalidates this snapshot.

  const brokerConnectionId = broker.id;
  const userId = broker.user_id;
  const connectionVersion = broker.connection_version;
  const brokerAccountId = broker.broker_account_id;

  if (!brokerConnectionId?.trim()) {
    throw new Error("Broker connection ID is missing.");
  }

  if (!userId?.trim()) {
    throw new Error("Broker user ID is missing.");
  }

  if (
    !Number.isSafeInteger(connectionVersion) ||
    connectionVersion < 1
  ) {
    throw new Error("Invalid broker connection version.");
  }

  if (!brokerAccountId?.trim()) {
    throw new Error("Broker account ID is missing.");
  }

  if (!broker.flex_query_id?.trim()) {
    throw new Error("IBKR Flex Query ID is missing.");
  }

  if (!broker.flex_token?.trim()) {
    throw new Error("IBKR Flex Token is missing.");
  }

  console.log("IBKR ACCOUNT:", brokerAccountId);

  console.log("FLEX QUERY:", broker.flex_query_id);

  const xml = await fetchFlexStatement(broker);

  console.log(
    "XML RECEIVED:",
    xml.length,
    "bytes"
  );

  const executions = await parseIBKRCsv(xml);

  if (executions.length === 0) {
    console.log(
      "NO EXECUTIONS FOUND. SKIPPING SYNC."
    );

    return {
      success: true,
      brokerAccountId,
      xmlLength: xml.length,
      executionCount: 0,
    };
  }

  const executionDates = Array.from(
    new Set(
      executions.map(
        (execution) => execution.date
      )
    )
  );

  console.log(
    "PARSED EXECUTIONS:",
    executions.length
  );

  await replaceBrokerExecutionsAtomically(
    executions,
    userId,
    brokerConnectionId,
    connectionVersion,
    brokerAccountId,
    executionDates
  );

  return {
    success: true,
    brokerAccountId,
    xmlLength: xml.length,
    executionCount: executions.length,
  };
}
