
import type { Trade } from "@/types/trade";

import { groupTradesByLogicalOrder } from "@/lib/trades/calculateLogicalTradeCount";

export interface SecondaryMetricsAnalyticsData {
  mostTradedTicker: string;
  mostTradedTradeCount: number;
  tradeFrequency: number;
  activeTradingDays: number;
}

// =================================================
// LOGICAL TRADE REPRESENTATIVES
// =================================================

/**
 * Converts FIFO allocation rows into logical trades.
 *
 * First groups allocations by logical broker order, then
 * partitions each order by contract to prevent different
 * instruments from being incorrectly combined.
 *
 * Missing contract keys fall back to individual trade IDs
 * to avoid merging records when instrument identity is unknown.
 */
function getLogicalTradeRepresentatives(
  trades: Trade[]
): Trade[] {
  const logicalTrades: Trade[] = [];

  const orderGroups = groupTradesByLogicalOrder(trades);

  for (const orderGroup of orderGroups) {
    const tradesByContract = new Map<string, Trade[]>();

    for (const trade of orderGroup.trades) {
      const contractKey = trade.contractKey?.trim().toUpperCase();

      const instrumentKey = contractKey
        ? `contract:${contractKey}`
        : `trade:${trade.id}`;

      const existingGroup =
        tradesByContract.get(instrumentKey) ?? [];

      existingGroup.push(trade);

      tradesByContract.set(instrumentKey, existingGroup);
    }

    for (const groupedTrades of tradesByContract.values()) {
      const representativeTrade = groupedTrades[0];

      if (representativeTrade) {
        logicalTrades.push(representativeTrade);
      }
    }
  }

  return logicalTrades;
}

// =================================================
// MOST TRADED TICKER
// =================================================

function calculateMostTradedTickerFromLogicalTrades(
  logicalTrades: Trade[]
): {
  ticker: string;
  tradeCount: number;
} {
  const counts = new Map<string, number>();

  for (const trade of logicalTrades) {
    const ticker = trade.ticker || "--";

    counts.set(
      ticker,
      (counts.get(ticker) ?? 0) + 1
    );
  }

  let mostTradedTicker = "--";
  let highestCount = 0;

  for (const [ticker, count] of counts) {
    if (count > highestCount) {
      mostTradedTicker = ticker;
      highestCount = count;
    }
  }

  return {
    ticker: mostTradedTicker,
    tradeCount: highestCount,
  };
}

export function calculateMostTradedTicker(
  trades: Trade[]
): {
  ticker: string;
  tradeCount: number;
} {
  const logicalTrades =
    getLogicalTradeRepresentatives(trades);

  return calculateMostTradedTickerFromLogicalTrades(
    logicalTrades
  );
}

// =================================================
// ACTIVE TRADING DAYS
// =================================================

export function calculateActiveTradingDays(
  trades: Trade[]
): number {
  return new Set(
    trades.map((trade) => {
      const sourceDate =
        trade.closedAt || trade.date;

      return sourceDate.includes("T")
        ? sourceDate.split("T")[0]
        : sourceDate;
    })
  ).size;
}

// =================================================
// TRADE FREQUENCY
// =================================================

export function calculateTradeFrequency(
  totalTrades: number,
  activeTradingDays: number
): number {
  if (activeTradingDays === 0) {
    return 0;
  }

  return totalTrades / activeTradingDays;
}

// =================================================
// MASTER ANALYTICS
// =================================================

export function generateSecondaryMetricsAnalytics(
  trades: Trade[]
): SecondaryMetricsAnalyticsData {
  // Group once and reuse the result for both metrics.
  const logicalTrades =
    getLogicalTradeRepresentatives(trades);

  const {
    ticker,
    tradeCount,
  } = calculateMostTradedTickerFromLogicalTrades(
    logicalTrades
  );

  // Preserve the existing active-day calculation.
  const activeTradingDays =
    calculateActiveTradingDays(trades);

  const tradeFrequency =
    calculateTradeFrequency(
      logicalTrades.length,
      activeTradingDays
    );

  return {
    mostTradedTicker: ticker,
    mostTradedTradeCount: tradeCount,
    tradeFrequency,
    activeTradingDays,
  };
}
