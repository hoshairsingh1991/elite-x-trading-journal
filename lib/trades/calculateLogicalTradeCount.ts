
import Decimal from "decimal.js";

import type { Trade } from "@/types/trade";

export interface LogicalTradeGroup {
  key: string;
  trades: Trade[];
  representativeTrade: Trade;
}

export interface LogicalTradeSummary {
  quantity: number;
  entryPrice: number;
  exitPrice: number | null;
  pnl: number;
  fees: number;
  entryFees: number;
  exitFees: number;
  openedAt?: string;
  closedAt?: string | null;
  isOpen: boolean;
  status: Trade["status"];
}

function sumTradeValues(
  trades: readonly Trade[],
  getValue: (trade: Trade) => number | undefined
): number {

  return trades.reduce(
    (total, trade) => {

      const value = getValue(trade);

      if (
        typeof value !== "number" ||
        !Number.isFinite(value)
      ) {
        return total;
      }

      return total.plus(value);

    },
    new Decimal(0)
  ).toNumber();
}

function getWeightedAveragePrice(
  trades: readonly Trade[],
  getPrice: (trade: Trade) => number | null | undefined
): number | null {

  let weightedTotal = new Decimal(0);
  let totalQuantity = new Decimal(0);

  for (const trade of trades) {

    const price = getPrice(trade);
    const quantity = Math.abs(trade.quantity);

    if (
      price == null ||
      !Number.isFinite(price) ||
      !Number.isFinite(quantity) ||
      quantity <= 0
    ) {
      continue;
    }

    weightedTotal = weightedTotal.plus(
      new Decimal(price).mul(quantity)
    );

    totalQuantity = totalQuantity.plus(quantity);
  }

  if (totalQuantity.isZero()) {
    return null;
  }

  return weightedTotal
    .div(totalQuantity)
    .toNumber();
}

function getTimestamp(
  values: Array<string | null | undefined>,
  earliest: boolean
): string | undefined {

  const validValues = values
    .filter(
      (value): value is string =>
        typeof value === "string" &&
        value.trim().length > 0 &&
        Number.isFinite(Date.parse(value))
    )
    .sort(
      (a, b) =>
        Date.parse(a) - Date.parse(b)
    );

  return earliest
    ? validValues[0]
    : validValues[validValues.length - 1];
}

/**
 * Groups FIFO allocation records into logical trades.
 *
 * Closed trades use the closing execution.
 * Open trades use the opening execution.
 *
 * IBKR executions are grouped by account + OrderID.
 * Manual and legacy executions retain their existing
 * individual execution / trade identity.
 */
export function groupTradesByLogicalOrder(
  trades: readonly Trade[]
): LogicalTradeGroup[] {

  const groups = new Map<string, Trade[]>();

  for (const trade of trades) {

    const executions =
      trade.executions ?? [];

    const isOpenTrade =
      trade.isOpen === true ||
      trade.status === "OPEN";

    const relevantExecution =
      executions.length === 0
        ? undefined
        : isOpenTrade
          ? executions[0]
          : executions[executions.length - 1];

    const account =
      (
        relevantExecution?.account ??
        trade.account ??
        ""
      ).trim();

    const role =
      isOpenTrade
        ? "open"
        : "closed";

    const brokerOrderId =
      relevantExecution?.brokerOrderId?.trim();

    const executionId =
      relevantExecution?.id?.trim();

    let key: string;

    if (brokerOrderId) {

      key = `broker-order:${JSON.stringify([
        account,
        role,
        brokerOrderId,
      ])}`;

    } else if (executionId) {

      key = `execution:${JSON.stringify([
        account,
        role,
        executionId,
      ])}`;

    } else {

      key = `trade:${JSON.stringify([
        account,
        role,
        trade.id,
      ])}`;
    }

    const existingGroup =
      groups.get(key);

    if (existingGroup) {
      existingGroup.push(trade);
    } else {
      groups.set(key, [trade]);
    }
  }

  return Array.from(
    groups.entries()
  ).map(([key, groupedTrades]) => ({
    key,
    trades: groupedTrades,
    representativeTrade: groupedTrades[0],
  }));
}


/**
 * Groups FIFO allocation records into logical trades
 * while keeping different contracts under the same
 * broker order separate.
 *
 * Grouping:
 * 1. Account
 * 2. Open / closed role
 * 3. Broker order identity
 * 4. Normalized contract key
 *
 * Missing contract keys retain individual trade identity.
 */
export function groupTradesByLogicalContract(
  trades: readonly Trade[]
): LogicalTradeGroup[] {
  return groupTradesByLogicalOrder(trades).flatMap(
    (orderGroup) => {
      const contractGroups =
        new Map<string, Trade[]>();

      for (const trade of orderGroup.trades) {
        const contractKey =
          trade.contractKey?.trim().toUpperCase();

        const contractIdentity = contractKey
          ? `contract:${contractKey}`
          : `trade:${trade.id}`;

        const existing =
          contractGroups.get(contractIdentity) ?? [];

        existing.push(trade);

        contractGroups.set(
          contractIdentity,
          existing
        );
      }

      return Array.from(
        contractGroups.entries()
      ).map(([contractIdentity, groupedTrades]) => ({
        key: `${orderGroup.key}:${contractIdentity}`,
        trades: groupedTrades,
        representativeTrade: groupedTrades[0],
      }));
    }
  );
}


/**
 * Produces display values for a logical trade group.
 *
 * P&L and commissions are summed from the existing
 * FIFO allocations. They are never recalculated.
 */
export function summarizeLogicalTradeGroup(
  group: LogicalTradeGroup
): LogicalTradeSummary {

  const trades = group.trades;

  const isOpen =
    trades.some(
      (trade) =>
        trade.isOpen === true ||
        trade.status === "OPEN"
    );

  const quantity =
    sumTradeValues(
      trades,
      (trade) => Math.abs(trade.quantity)
    );

  const pnl =
    sumTradeValues(
      trades,
      (trade) => trade.pnl
    );

  const fees =
    sumTradeValues(
      trades,
      (trade) => trade.fees
    );

  const entryFees =
    sumTradeValues(
      trades,
      (trade) => trade.entryFees
    );

  const exitFees =
    sumTradeValues(
      trades,
      (trade) => trade.exitFees
    );

  const entryPrice =
    getWeightedAveragePrice(
      trades,
      (trade) => trade.entryPrice
    ) ??
    group.representativeTrade.entryPrice;

  const exitPrice =
    isOpen
      ? null
      : getWeightedAveragePrice(
          trades,
          (trade) => trade.exitPrice
        );

  const openedAt =
    getTimestamp(
      trades.map(
        (trade) => trade.openedAt
      ),
      true
    ) ??
    group.representativeTrade.openedAt;

  const closedAt =
    isOpen
      ? null
      : getTimestamp(
          trades.map(
            (trade) => trade.closedAt
          ),
          false
        ) ?? null;

  const status: Trade["status"] =
    isOpen
      ? "OPEN"
      : pnl > 0
        ? "WIN"
        : pnl < 0
          ? "LOSS"
          : "BREAKEVEN";

  return {
    quantity,
    entryPrice,
    exitPrice,
    pnl,
    fees,
    entryFees,
    exitFees,
    openedAt,
    closedAt,
    isOpen,
    status,
  };
}

/**
 * Counts logical trade groups rather than FIFO
 * allocation records.
 */
export function calculateLogicalTradeCount(
  trades: readonly Trade[]
): number {

  return groupTradesByLogicalOrder(
    trades
  ).length;
}
