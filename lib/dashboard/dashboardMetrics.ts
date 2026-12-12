
import { Trade } from "@/types/trade";

import {
  generatePnLAnalytics,
} from "@/lib/analytics/pnlAnalytics";

import {
  groupTradesByLogicalOrder,
  summarizeLogicalTradeGroup,
} from "@/lib/trades/calculateLogicalTradeCount";

import type {
  LogicalTradeGroup,
  LogicalTradeSummary,
} from "@/lib/trades/calculateLogicalTradeCount";

export interface DashboardMetrics {
  netPnL: number;

  totalTrades: number;

  winningTrades: number;

  losingTrades: number;

  winRate: number;

  avgWin: number;

  avgLoss: number;

  profitFactor: number;

  expectancy: number;

  bestDay: number;

  bestDayDate: string;

  worstDay: number;

  worstDayDate: string;

  streak: number;

  streakType: "WINNING" | "LOSING";

  volatility: number;

  mostTradedSymbol: string;

  averageTradeDurationMinutes: number;
}

export interface DashboardMetricsInput {
  activityTrades: Trade[];
  realizedTrades: Trade[];
}

// =================================================
// TRADE LIFECYCLE
// =================================================

export function isClosedTrade(
  trade: Trade
): boolean {
  return (
    !trade.isOpen &&
    (
      trade.status === "WIN" ||
      trade.status === "LOSS" ||
      trade.status === "BREAKEVEN"
    )
  );
}


// =================================================
// HELPERS
// =================================================

interface DashboardLogicalTrade {
  group: LogicalTradeGroup;
  summary: LogicalTradeSummary;
  ticker: string;
}

/**
 * Uses the shared logical-order grouping engine,
 * then partitions each order by contract.
 *
 * Different option contracts must never be collapsed
 * merely because they share the same IBKR OrderID.
 *
 * Missing contract keys fall back to trade identity.
 */
function getDashboardLogicalTrades(
  trades: readonly Trade[]
): DashboardLogicalTrade[] {
  return groupTradesByLogicalOrder(trades).flatMap(
    (orderGroup) => {
      const instrumentGroups =
        new Map<string, Trade[]>();

      for (const trade of orderGroup.trades) {
        const contractKey =
          trade.contractKey?.trim().toUpperCase();

        const instrumentKey = contractKey
          ? `contract:${contractKey}`
          : `trade:${trade.id}`;

        const existing =
          instrumentGroups.get(instrumentKey) ?? [];

        existing.push(trade);

        instrumentGroups.set(
          instrumentKey,
          existing
        );
      }

      return Array.from(
        instrumentGroups.entries()
      ).map(([instrumentKey, groupedTrades]) => {
        const group: LogicalTradeGroup = {
          key: `${orderGroup.key}:${instrumentKey}`,
          trades: groupedTrades,
          representativeTrade: groupedTrades[0],
        };

        return {
          group,
          summary: summarizeLogicalTradeGroup(group),
          ticker: group.representativeTrade.ticker || "",
        };
      });
    }
  );
}

// =================================================
// WIN / LOSS CLASSIFICATION
// =================================================

function calculateWinningTrades(
  trades: DashboardLogicalTrade[]
): DashboardLogicalTrade[] {
  return trades.filter(
    (trade) =>
      trade.summary.status === "WIN"
  );
}

function calculateLosingTrades(
  trades: DashboardLogicalTrade[]
): DashboardLogicalTrade[] {
  return trades.filter(
    (trade) =>
      trade.summary.status === "LOSS"
  );
}

// =================================================
// AVERAGE LOSS
// =================================================

function calculateAverageLoss(
  trades: DashboardLogicalTrade[]
): number {
  const losingTrades =
    calculateLosingTrades(trades);

  if (losingTrades.length === 0) {
    return 0;
  }

  const totalLoss =
    losingTrades.reduce(
      (sum, trade) =>
        sum + Math.abs(trade.summary.pnl),
      0
    );

  return totalLoss / losingTrades.length;
}

// =================================================
// PROFIT FACTOR
// =================================================

function calculateProfitFactor(
  trades: DashboardLogicalTrade[]
): number {
  const winningTrades =
    calculateWinningTrades(trades);

  const losingTrades =
    calculateLosingTrades(trades);

  const grossProfit =
    winningTrades.reduce(
      (sum, trade) =>
        sum + trade.summary.pnl,
      0
    );

  const grossLoss =
    losingTrades.reduce(
      (sum, trade) =>
        sum + Math.abs(trade.summary.pnl),
      0
    );

  if (grossLoss === 0) {
    return 0;
  }

  return grossProfit / grossLoss;
}

// =================================================
// EXPECTANCY
// =================================================

function calculateExpectancy(
  trades: DashboardLogicalTrade[]
): number {
  const winningTrades =
    calculateWinningTrades(trades);

  const losingTrades =
    calculateLosingTrades(trades);

  // Preserve the existing convention:
  // Breakeven trades are excluded from the
  // win/loss expectancy probability denominator.
  const classifiedTrades =
    winningTrades.length +
    losingTrades.length;

  if (classifiedTrades === 0) {
    return 0;
  }

  const grossProfit =
    winningTrades.reduce(
      (sum, trade) =>
        sum + trade.summary.pnl,
      0
    );

  const averageWin =
    winningTrades.length > 0
      ? grossProfit / winningTrades.length
      : 0;

  const averageLoss =
    calculateAverageLoss(trades);

  const winRate =
    winningTrades.length / classifiedTrades;

  const lossRate =
    losingTrades.length / classifiedTrades;

  return (
    winRate * averageWin -
    lossRate * averageLoss
  );
}

// =================================================
// MOST TRADED SYMBOL
// =================================================

function calculateMostTradedSymbol(
  trades: DashboardLogicalTrade[]
): string {
  const counts = new Map<string, number>();

  for (const trade of trades) {
    const ticker = trade.ticker;

    if (!ticker) {
      continue;
    }

    counts.set(
      ticker,
      (counts.get(ticker) ?? 0) + 1
    );
  }

  let mostTraded = "";
  let highestCount = 0;

  for (const [ticker, count] of counts) {
    if (count > highestCount) {
      highestCount = count;
      mostTraded = ticker;
    }
  }

  return mostTraded;
}

// =================================================
// AVERAGE TRADE DURATION
// =================================================

function calculateAverageTradeDuration(
  trades: DashboardLogicalTrade[]
): number {
  const durations: number[] = [];

  for (const logicalTrade of trades) {
    const { group, summary } = logicalTrade;

    if (
      summary.openedAt &&
      summary.closedAt
    ) {
      const opened =
        Date.parse(summary.openedAt);

      const closed =
        Date.parse(summary.closedAt);

      const minutes =
        (closed - opened) / (1000 * 60);

      if (
        Number.isFinite(minutes) &&
        minutes > 0
      ) {
        durations.push(minutes);
        continue;
      }
    }

    // Legacy fallback: use at most one holding duration
    // for this logical trade, never one per allocation.
    const holdingDays =
      group.trades.find(
        (trade) =>
          typeof trade.holdingDays === "number" &&
          Number.isFinite(trade.holdingDays) &&
          trade.holdingDays > 0
      )?.holdingDays;

    if (holdingDays !== undefined) {
      durations.push(holdingDays * 24 * 60);
    }
  }

  if (durations.length === 0) {
    return 0;
  }

  const total =
    durations.reduce(
      (sum, duration) =>
        sum + duration,
      0
    );

  return total / durations.length;
}



// =================================================
// MASTER DASHBOARD METRICS
// =================================================

export function getDashboardMetrics({
  activityTrades,
  realizedTrades,
}: DashboardMetricsInput): DashboardMetrics {

  // Only valid closed trades participate in
  // realized performance calculations.
  const closedTrades =
    realizedTrades.filter(isClosedTrade);

  // Keep the original allocation records for
  // daily P&L, net P&L, streaks and volatility.
  const analytics =
    generatePnLAnalytics(
      closedTrades,
      "ALL"
    );

  // Logical grouping is applied separately for
  // trade-level outcome and duration calculations.
  const closedLogicalTrades =
    getDashboardLogicalTrades(closedTrades);

  const activityLogicalTrades =
    getDashboardLogicalTrades(activityTrades);

  const winningTrades =
    calculateWinningTrades(closedLogicalTrades);

  const losingTrades =
    calculateLosingTrades(closedLogicalTrades);

  const totalTrades =
    closedLogicalTrades.length;

  // IMPORTANT:
  // Net P&L remains the sum of original FIFO
  // allocations. Do not sum the logical summaries
  // here as a second accounting calculation.
  const netPnL =
    closedTrades.reduce(
      (sum, trade) =>
        sum + (trade.pnl || 0),
      0
    );

  const avgWin =
    winningTrades.length > 0
      ? winningTrades.reduce(
          (sum, trade) =>
            sum + trade.summary.pnl,
          0
        ) / winningTrades.length
      : 0;

  const avgLoss =
    calculateAverageLoss(
      closedLogicalTrades
    );

  const winRate =
    totalTrades > 0
      ? (
          winningTrades.length /
          totalTrades
        ) * 100
      : 0;

  return {
    netPnL,

    totalTrades,

    winningTrades: winningTrades.length,

    losingTrades: losingTrades.length,

    winRate,

    avgWin,

    avgLoss,

    profitFactor:
      calculateProfitFactor(
        closedLogicalTrades
      ),

    expectancy:
      calculateExpectancy(
        closedLogicalTrades
      ),

    bestDay:
      analytics.bestDay,

    bestDayDate:
      analytics.bestDayDate,

    worstDay:
      analytics.worstDay,

    worstDayDate:
      analytics.worstDayDate,

    streak:
      analytics.streak,

    streakType:
      analytics.streakType,

    volatility:
      analytics.volatility,

    mostTradedSymbol:
      calculateMostTradedSymbol(
        activityLogicalTrades
      ),

    averageTradeDurationMinutes:
      calculateAverageTradeDuration(
        closedLogicalTrades
      ),
  };
}
