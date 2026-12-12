import { Trade } from "@/types/trade";

import {
  groupTradesByLogicalOrder,
  type LogicalTradeGroup,
} from "@/lib/trades/calculateLogicalTradeCount";

// =================================================
// PERFORMANCE BREAKDOWN ROW TYPES
// =================================================

export interface PerformanceMixRow {
  key: string;
  asset: string;

  leftLabel: string;
  rightLabel: string;

  leftTrades: number;
  rightTrades: number;

  leftCompletedTrades: number;
rightCompletedTrades: number;

  leftPnl: number;
  rightPnl: number;

  leftWinRate: number;
  rightWinRate: number;

  leftCommissions: number;
  rightCommissions: number;
}

export interface PerformanceWeekdayRow {
  day: string;
  trades: number;
  pnl: number;
  winRate: number;
  commissions: number;
}

export interface PerformanceSymbolRow {
  symbol: string;
  asset: string;

  trades: number;
  pnl: number;
  winRate: number;
  commissions: number;
}

// =================================================
// EXISTING PERFORMANCE BREAKDOWN DATA
// =================================================

export interface PerformanceBreakdownData {
  longPnL: number;
  shortPnL: number;

  commissions: number;
  realizedCommissions: number;

  netTradingPnL: number;
  grossPnL: number;

  longTrades: number;
  shortTrades: number;

  longPercentage: number;
  shortPercentage: number;

  // Canonical view data
  mixRows: PerformanceMixRow[];
  weekdayRows: PerformanceWeekdayRow[];
  symbolRows: PerformanceSymbolRow[];
}

// =================================================
// COMPLETED TRADE RULE
// =================================================

export function isCompletedTrade(trade: Trade): boolean {
  return (
    !trade.isOpen &&
    (
      trade.status === "WIN" ||
      trade.status === "LOSS" ||
      trade.status === "BREAKEVEN"
    )
  );
}

/**
 * Performance Breakdown grouping.
 *
 * First groups records using the existing logical-order rules.
 * Then separates different instruments within each order group.
 *
 * This prevents different option contracts from being combined
 * simply because they share an IBKR OrderID.
 *
 * Records without a contractKey retain individual trade identity
 * rather than being merged without reliable instrument identity.
 */
function groupPerformanceBreakdownTrades(
  trades: readonly Trade[]
): LogicalTradeGroup[] {
  const orderGroups =
    groupTradesByLogicalOrder(trades);

  return orderGroups.flatMap((orderGroup) => {
    const instrumentGroups =
      new Map<string, Trade[]>();

    for (const trade of orderGroup.trades) {
      const contractKey =
        trade.contractKey
          ?.trim()
          .toUpperCase();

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
    ).map(([instrumentKey, groupedTrades]) => ({
      key: `${orderGroup.key}:${instrumentKey}`,
      trades: groupedTrades,
      representativeTrade: groupedTrades[0],
    }));
  });
}

// =================================================
// ASSET TYPE NORMALIZATION
// =================================================

function getAssetType(trade: Trade): string {
  const assetType = (
    trade.assetType ?? ""
  )
    .trim()
    .toUpperCase();

  switch (assetType) {
    case "STOCK":
    case "STOCKS":
    case "STK":
      return "Stocks";

    case "OPTION":
    case "OPTIONS":
    case "OPT":
      return "Options";

    case "CRYPTO":
      return "Crypto";

    case "FOREX":
    case "CASH":
      return "Forex";

    case "FUT":
    case "FUTURE":
    case "FUTURES":
      return "Futures";

    default:
      return "Other";
  }
}

// =================================================
// MANUAL TRADE DETECTION
// =================================================

function isManualTrade(trade: Trade): boolean {
  const contractKey =
    trade.contractKey?.trim().toUpperCase();

  // Legacy local manual trades do not have a
  // canonical contract key.
  return (
    !contractKey ||
    contractKey.startsWith("MANUAL-")
  );
}

// =================================================
// OPTION TYPE DETECTION
// =================================================

function getOptionType(
  trade: Trade
): "CALL" | "PUT" | null {
  const contractInformation = [
    trade.contractKey ?? "",
    trade.contract ?? "",
  ]
    .join(" ")
    .toUpperCase();

  // Supports token formats such as:
  // QQQ_2026-05-15_C_480
  // QQQ_2026-05-15_P_510
  // QQQ_2026-05-15_C
  // QQQ 15 MAY 2026 480 CALL
  // SPY 15 MAY 2026 510 PUT
  const hasCall = /(?:^|[^A-Z0-9])(?:C|CALLS?)(?=$|[^A-Z0-9])/
    .test(contractInformation);

  const hasPut = /(?:^|[^A-Z0-9])(?:P|PUTS?)(?=$|[^A-Z0-9])/
    .test(contractInformation);

  // Never guess if the contract is ambiguous.
  if (hasCall === hasPut) {
    return null;
  }

  return hasCall ? "CALL" : "PUT";
}

// =================================================
// COMPLETED P&L
// =================================================

function sumCompletedPnL(
  trades: Trade[]
): number {
  return trades
    .filter(isCompletedTrade)
    .reduce(
      (total, trade) => total + trade.pnl,
      0
    );
}

// =================================================
// COMMISSIONS
// =================================================

function sumCommissions(
  trades: Trade[]
): number {
  return trades.reduce(
    (total, trade) => total + trade.fees,
    0
  );
}


// =================================================
// LOGICAL TRADE WIN RATE
// =================================================

function isCompletedLogicalTrade(
  group: LogicalTradeGroup
): boolean {
  return (
    group.trades.length > 0 &&
    group.trades.every(isCompletedTrade)
  );
}

function calculateCompletedLogicalWinRate(
  groups: LogicalTradeGroup[]
): number {
  const completedGroups =
    groups.filter(isCompletedLogicalTrade);

  if (completedGroups.length === 0) {
    return 0;
  }

  const winningGroups =
    completedGroups.filter(
      (group) =>
        sumCompletedPnL(group.trades) > 0
    ).length;

  return Number(
    (
      winningGroups /
      completedGroups.length *
      100
    ).toFixed(1)
  );
}

// =================================================
// MIX AGGREGATION
// =================================================

interface MixBucket {
  key: string;
  asset: string;

  leftLabel: string;
  rightLabel: string;

  left: Trade[];
  right: Trade[];

  leftLogicalTrades: LogicalTradeGroup[];
  rightLogicalTrades: LogicalTradeGroup[];
}

const MIX_GROUP_DEFINITIONS: Omit<
  MixBucket,
  | "left"
  | "right"
  | "leftLogicalTrades"
  | "rightLogicalTrades"
>[] = [
  {
    key: "stocks",
    asset: "Stocks",
    leftLabel: "LONG",
    rightLabel: "SHORT",
  },
  {
    key: "options",
    asset: "Options",
    leftLabel: "CALLS",
    rightLabel: "PUTS",
  },
  {
    key: "manual-options",
    asset: "Man. Opt.",
    leftLabel: "LONG",
    rightLabel: "SHORT",
  },
  {
    key: "unclassified-options",
    asset: "Opt. Other",
    leftLabel: "LONG",
    rightLabel: "SHORT",
  },
  {
    key: "crypto",
    asset: "Crypto",
    leftLabel: "LONG",
    rightLabel: "SHORT",
  },
  {
    key: "forex",
    asset: "Forex",
    leftLabel: "LONG",
    rightLabel: "SHORT",
  },
  {
    key: "futures",
    asset: "Futures",
    leftLabel: "LONG",
    rightLabel: "SHORT",
  },
  {
    key: "other",
    asset: "Other",
    leftLabel: "LONG",
    rightLabel: "SHORT",
  },
];

function generateMixRows(
  logicalTrades: LogicalTradeGroup[]
): PerformanceMixRow[] {
  const buckets = new Map<string, MixBucket>();

for (const definition of MIX_GROUP_DEFINITIONS) {
  buckets.set(definition.key, {
    ...definition,
    left: [],
    right: [],
    leftLogicalTrades: [],
    rightLogicalTrades: [],
  });
}

for (const logicalTrade of logicalTrades) {
  const trade = logicalTrade.representativeTrade;

  const assetType = getAssetType(trade);

  let bucketKey: string;
  let direction: "LEFT" | "RIGHT";

  if (assetType === "Options") {
    if (isManualTrade(trade)) {
      bucketKey = "manual-options";
      direction =
        trade.side === "LONG" ? "LEFT" : "RIGHT";
    } else {
      const optionType = getOptionType(trade);

      if (optionType === "CALL") {
        bucketKey = "options";
        direction = "LEFT";
      } else if (optionType === "PUT") {
        bucketKey = "options";
        direction = "RIGHT";
      } else {
        bucketKey = "unclassified-options";
        direction =
          trade.side === "LONG" ? "LEFT" : "RIGHT";
      }
    }
  } else {
    switch (assetType) {
      case "Stocks":
        bucketKey = "stocks";
        break;

      case "Crypto":
        bucketKey = "crypto";
        break;

      case "Forex":
        bucketKey = "forex";
        break;

      case "Futures":
        bucketKey = "futures";
        break;

      default:
        bucketKey = "other";
        break;
    }

    direction =
      trade.side === "LONG" ? "LEFT" : "RIGHT";
  }

  const bucket = buckets.get(bucketKey);

  if (!bucket) {
    continue;
  }

  if (direction === "LEFT") {
    bucket.left.push(...logicalTrade.trades);
    bucket.leftLogicalTrades.push(logicalTrade);
  } else {
    bucket.right.push(...logicalTrade.trades);
    bucket.rightLogicalTrades.push(logicalTrade);
  }
}

  return MIX_GROUP_DEFINITIONS
    .map(definition => {
      const bucket = buckets.get(definition.key)!;

      return {
        key: bucket.key,
        asset: bucket.asset,

        leftLabel: bucket.leftLabel,
        rightLabel: bucket.rightLabel,

leftTrades: bucket.leftLogicalTrades.length,
rightTrades: bucket.rightLogicalTrades.length,

leftCompletedTrades:
  bucket.leftLogicalTrades.filter(
    isCompletedLogicalTrade
  ).length,

rightCompletedTrades:
  bucket.rightLogicalTrades.filter(
    isCompletedLogicalTrade
  ).length,

// Preserve existing FIFO allocation-based accounting.
leftPnl: sumCompletedPnL(bucket.left),
rightPnl: sumCompletedPnL(bucket.right),

leftWinRate: calculateCompletedLogicalWinRate(
  bucket.leftLogicalTrades
),

rightWinRate: calculateCompletedLogicalWinRate(
  bucket.rightLogicalTrades
),

// Preserve existing commission calculations.
leftCommissions: sumCommissions(bucket.left),
rightCommissions: sumCommissions(bucket.right),
      };
    })
.filter((row) => {
  const conditionalRows = [
    "other",
    "manual-options",
    "unclassified-options",
  ];

  if (conditionalRows.includes(row.key)) {
    return (
      row.leftTrades > 0 ||
      row.rightTrades > 0
    );
  }

  return true;
})
.sort((a, b) => {
  const tradesA = a.leftTrades + a.rightTrades;
  const tradesB = b.leftTrades + b.rightTrades;

  return tradesB - tradesA;
});
}

// =================================================
// LOCAL DATE PARSING
// =================================================

function parseTradeDate(
  dateString: string
): Date | null {
  const datePart = dateString.split("T")[0];

  const match = /^(\d{4})-(\d{2})-(\d{2})$/
    .exec(datePart);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(
    year,
    month - 1,
    day
  );

  // Reject invalid calendar dates.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

function getLogicalTradeDate(
  group: LogicalTradeGroup
): string {
  let latestDateString:
    | string
    | undefined;

  let latestDate: Date | null = null;

  for (const trade of group.trades) {
    const parsedDate =
      parseTradeDate(trade.date);

    if (!parsedDate) {
      continue;
    }

    if (
      !latestDate ||
      parsedDate.getTime() > latestDate.getTime()
    ) {
      latestDate = parsedDate;
      latestDateString = trade.date;
    }
  }

  return (
    latestDateString ??
    group.representativeTrade.date
  );
}

// =================================================
// WEEKDAY AGGREGATION
// =================================================

const STANDARD_WEEKDAYS = [
  { dayNumber: 1, day: "Monday" },
  { dayNumber: 2, day: "Tuesday" },
  { dayNumber: 3, day: "Wednesday" },
  { dayNumber: 4, day: "Thursday" },
  { dayNumber: 5, day: "Friday" },
];

function generateWeekdayRows(
  logicalTrades: LogicalTradeGroup[]
): PerformanceWeekdayRow[] {
  const completedGroups =
    logicalTrades.filter(isCompletedLogicalTrade);

  // Logical trade counts and Win Rate are attributed
  // to the group's latest closing date.
  const logicalTradesByDay =
    new Map<number, LogicalTradeGroup[]>();

  // P&L and commissions retain each allocation's
  // original closing date.
  const allocationsByDay =
    new Map<number, Trade[]>();

  for (const group of completedGroups) {
    // Assign the logical trade to its latest closing date.
    const logicalDate = parseTradeDate(
      getLogicalTradeDate(group)
    );

    if (logicalDate) {
      const dayNumber = logicalDate.getDay();

      const existingGroups =
        logicalTradesByDay.get(dayNumber) ?? [];

      existingGroups.push(group);

      logicalTradesByDay.set(
        dayNumber,
        existingGroups
      );
    }

    // Assign each FIFO allocation to its own closing date.
    for (const trade of group.trades) {
      const allocationDate =
        parseTradeDate(trade.date);

      if (!allocationDate) {
        continue;
      }

      const dayNumber = allocationDate.getDay();

      const existingAllocations =
        allocationsByDay.get(dayNumber) ?? [];

      existingAllocations.push(trade);

      allocationsByDay.set(
        dayNumber,
        existingAllocations
      );
    }
  }

  const buildRow = (
    dayNumber: number,
    day: string
  ): PerformanceWeekdayRow => {
    const dayGroups =
      logicalTradesByDay.get(dayNumber) ?? [];

    const dayAllocations =
      allocationsByDay.get(dayNumber) ?? [];

    return {
      day,

      // Count logical trades, not FIFO allocations.
      trades: dayGroups.length,

      // Preserve original allocation-date attribution.
      pnl: sumCompletedPnL(dayAllocations),

      // Win Rate uses completed logical trades.
      winRate:
        calculateCompletedLogicalWinRate(dayGroups),

      // Preserve original commission-date attribution.
      commissions:
        sumCommissions(dayAllocations),
    };
  };

  const weekdayRows =
    STANDARD_WEEKDAYS.map(
      ({ dayNumber, day }) =>
        buildRow(dayNumber, day)
    );

  // Include weekends when either logical trades or
  // financial allocations exist on that day.
  if (
    (logicalTradesByDay.get(6) ?? []).length > 0 ||
    (allocationsByDay.get(6) ?? []).length > 0
  ) {
    weekdayRows.push(
      buildRow(6, "Saturday")
    );
  }

  if (
    (logicalTradesByDay.get(0) ?? []).length > 0 ||
    (allocationsByDay.get(0) ?? []).length > 0
  ) {
    weekdayRows.push(
      buildRow(0, "Sunday")
    );
  }

  return weekdayRows;
}

// =================================================
// SYMBOL AGGREGATION
// =================================================

function generateSymbolRows(
  logicalTrades: LogicalTradeGroup[]
): PerformanceSymbolRow[] {
  const groups =
    new Map<string, LogicalTradeGroup[]>();

  for (const logicalTrade of logicalTrades) {
    const trade = logicalTrade.representativeTrade;

    const symbol =
      trade.ticker.trim().toUpperCase() ||
      "UNKNOWN";

    const existing =
      groups.get(symbol) ?? [];

    existing.push(logicalTrade);

    groups.set(symbol, existing);
  }

  return Array.from(groups.entries())
    .map(([symbol, symbolGroups]) => {
      const symbolTrades =
        symbolGroups.flatMap(
          (group) => group.trades
        );

      const assetTypes = Array.from(
        new Set(
          symbolTrades.map(getAssetType)
        )
      );

      return {
        symbol,

        asset:
          assetTypes.length === 1
            ? assetTypes[0]
            : "Mixed",

        // Count logical trades, including open trades.
        trades: symbolGroups.length,

        // Preserve existing FIFO allocation-based accounting.
        pnl: sumCompletedPnL(symbolTrades),

        winRate:
          calculateCompletedLogicalWinRate(symbolGroups),

        commissions:
          sumCommissions(symbolTrades),
      };
    })
    .sort(
      (a, b) =>
        b.trades - a.trades ||
        a.symbol.localeCompare(b.symbol)
    );
}

// =================================================
// REALIZED LONG P&L
// =================================================

export function calculateLongPnL(
  trades: Trade[]
): number {
  return trades
    .filter(
      trade =>
        isCompletedTrade(trade) &&
        trade.side === "LONG"
    )
    .reduce(
      (total, trade) =>
        total + trade.pnl,
      0
    );
}

// =================================================
// REALIZED SHORT P&L
// =================================================

export function calculateShortPnL(
  trades: Trade[]
): number {
  return trades
    .filter(
      trade =>
        isCompletedTrade(trade) &&
        trade.side === "SHORT"
    )
    .reduce(
      (total, trade) =>
        total + trade.pnl,
      0
    );
}

// =================================================
// EXISTING COMMISSIONS
// =================================================

export function calculateCommissions(
  trades: Trade[]
): number {
  return trades.reduce(
    (total, trade) =>
      total + trade.fees,
    0
  );
}

// =================================================
// MASTER PERFORMANCE BREAKDOWN
// =================================================

export function generatePerformanceBreakdownAnalytics(
  trades: Trade[]
): PerformanceBreakdownData {
    // Create logical groups for the three breakdown views.
  const logicalTrades =
    groupPerformanceBreakdownTrades(trades);
  // Preserve the existing summary calculations.
  const longPnL =
    calculateLongPnL(trades);

  const shortPnL =
    calculateShortPnL(trades);

const commissions =
  calculateCommissions(trades);

// Only completed-trade commissions
// are used to calculate realized Gross P&L.

const realizedCommissions =
  calculateCommissions(
    trades.filter(isCompletedTrade)
  );

const netTradingPnL =
  longPnL + shortPnL;

const grossPnL =
  netTradingPnL + realizedCommissions;

  const longTrades =
    trades.filter(
      trade => trade.side === "LONG"
    ).length;

  const shortTrades =
    trades.filter(
      trade => trade.side === "SHORT"
    ).length;

  const totalDirectionalTrades =
    longTrades + shortTrades;

  const longPercentage =
    totalDirectionalTrades > 0
      ? (longTrades / totalDirectionalTrades) * 100
      : 0;

  const shortPercentage =
    totalDirectionalTrades > 0
      ? (shortTrades / totalDirectionalTrades) * 100
      : 0;

  return {
    longPnL,
    shortPnL,
    commissions,
    realizedCommissions,
    netTradingPnL,
    grossPnL,
    longTrades,
    shortTrades,
    longPercentage,
    shortPercentage,

    // Real data for the three Performance Breakdown views.
mixRows: generateMixRows(logicalTrades),
weekdayRows: generateWeekdayRows(logicalTrades),
symbolRows: generateSymbolRows(logicalTrades),
  };
}