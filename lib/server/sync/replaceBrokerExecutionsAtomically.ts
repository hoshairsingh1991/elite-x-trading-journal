
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";
import type { NormalizedExecution } from "@/types/trade";

export async function replaceBrokerExecutionsAtomically(
  executions: NormalizedExecution[],
  userId: string,
  brokerConnectionId: string,
  connectionVersion: number,
  account: string,
  executionDates: string[]
) {
  if (!Array.isArray(executions) || executions.length === 0) {
    throw new Error(
      "No executions provided for replacement."
    );
  }

  if (!userId.trim()) {
    throw new Error("User ID is required.");
  }

  if (!brokerConnectionId.trim()) {
    throw new Error("Broker connection ID is required.");
  }

  if (
    !Number.isSafeInteger(connectionVersion) ||
    connectionVersion < 1
  ) {
    throw new Error("Invalid broker connection version.");
  }

  if (!account.trim()) {
    throw new Error("Broker account is required.");
  }

  if (
    !Array.isArray(executionDates) ||
    executionDates.length === 0 ||
    executionDates.some(
      (date) => typeof date !== "string" || !date.trim()
    )
  ) {
    throw new Error(
      "No valid execution dates provided for replacement."
    );
  }

  const serializedExecutions = executions.map(
    (execution) => ({
      id: execution.id,
      broker_execution_id: execution.brokerExecutionId,
      broker_order_id: execution.brokerOrderId,
      date: execution.date,
      execution_timestamp: execution.executionTimestamp,
      ticker: execution.ticker,
      contract: execution.contract,
      contract_key: execution.contractKey,
      exchange: execution.exchange,
      action: execution.action,
      side: execution.action,
      quantity: execution.quantity,
      execution_price: execution.executionPrice,
      execution_value: execution.executionValue,
      fees: execution.fees,
      currency: execution.currency,
      fee_currency: execution.feeCurrency,
      account: execution.account,
      asset_type: execution.assetType,
      multiplier: execution.multiplier,
    })
  );

  // Preserve the existing execution ID deduplication behavior.
  const uniqueExecutions = Array.from(
    new Map(
      serializedExecutions.map((execution) => [
        execution.id,
        execution,
      ])
    ).values()
  );

  const { data, error } = await supabaseAdmin.rpc(
    "replace_broker_executions_atomically",
    {
      p_user_id: userId,
      p_broker_connection_id: brokerConnectionId,
      p_connection_version: connectionVersion,
      p_account: account,
      p_execution_dates: executionDates,
      p_executions: uniqueExecutions,
    }
  );

  if (error) {
    console.error(
      "ATOMIC BROKER EXECUTION REPLACEMENT FAILED:",
      error
    );

    throw error;
  }

  console.log(
    "ATOMIC BROKER EXECUTIONS REPLACED:",
    data
  );

  return data;
}
