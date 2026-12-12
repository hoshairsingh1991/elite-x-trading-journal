
import { describe, expect, it } from "vitest";

import type {
  Trade,
  NormalizedExecution,
} from "@/types/trade";

import {
  getDashboardMetrics,
  isClosedTrade,
} from "@/lib/dashboard/dashboardMetrics";


 // =================================================
 // TEST FIXTURE
 // =================================================

interface MakeTradeInput {
  id: string;
  ticker?: string;
  contractKey?: string;
  brokerOrderId?: string;
  account?: string;
  pnl: number;
  status?: Trade["status"];
  isOpen?: boolean;
  openedAt?: string;
  closedAt?: string | null;
  holdingDays?: number;
  date?: string;
  quantity?: number;
  withoutTimestamps?: boolean;
}

function makeExecution(
  id: string,
  action: "BUY" | "SELL",
  input: {
    ticker: string;
    contract: string;
    contractKey?: string;
    brokerOrderId?: string;
    account: string;
    timestamp: string;
  }
): NormalizedExecution {
  return {
    id,

    date: input.timestamp.slice(0, 10),

    executionTimestamp: input.timestamp,

    ticker: input.ticker,

    contract: input.contract,

    ...(input.contractKey
      ? { contractKey: input.contractKey }
      : {}),

    ...(input.brokerOrderId
      ? { brokerOrderId: input.brokerOrderId }
      : {}),

    action,

    quantity: 1,

    executionPrice: 1,

    executionValue: 1,

    fees: 0,

    currency: "USD",

    account: input.account,

    assetType: "Options",

    multiplier: 100,
  };
}

function makeTrade(
  input: MakeTradeInput
): Trade {
  const {
    id,
    ticker = "QQQ",
    contractKey,
    brokerOrderId,
    account = "IBKR-TEST",
    pnl,
    holdingDays = 0,
    date = "2026-12-12",
    quantity = 1,
    withoutTimestamps = false,
  } = input;

  const status: Trade["status"] =
    input.status ??
    (
      pnl > 0
        ? "WIN"
        : pnl < 0
          ? "LOSS"
          : "BREAKEVEN"
    );

  const isOpen =
    input.isOpen ?? status === "OPEN";

  const openedAt =
    withoutTimestamps
      ? undefined
      : input.openedAt ??
        "2026-12-12T09:30:00.000Z";

  const closedAt =
    withoutTimestamps || isOpen
      ? null
      : input.closedAt ??
        "2026-12-12T10:00:00.000Z";

  const contract =
    contractKey ?? ticker;

  const executionInput = {
    ticker,
    contract,
    ...(contractKey ? { contractKey } : {}),
    ...(brokerOrderId ? { brokerOrderId } : {}),
    account,
  };

  const executionTimestamp =
    openedAt ?? `${date}T09:30:00.000Z`;

  const executions: NormalizedExecution[] =
    isOpen
      ? [
          makeExecution(
            `${id}-open`,
            "BUY",
            {
              ...executionInput,
              timestamp: executionTimestamp,
            }
          ),
        ]
      : [
          makeExecution(
            `${id}-entry`,
            "BUY",
            {
              ...executionInput,
              timestamp: executionTimestamp,
            }
          ),
          makeExecution(
            `${id}-exit`,
            "SELL",
            {
              ...executionInput,
              timestamp:
                closedAt ?? `${date}T10:00:00.000Z`,
            }
          ),
        ];

  const trade = {
    id,

    ticker,

    contract,

    ...(contractKey ? { contractKey } : {}),

    side: "LONG",

    status,

    date,

    strategy: "Test Strategy",

    setup: "Test Setup",

    session: "NEW_YORK_AM",

    assetType: "Options",

    account,

    entryPrice: 1,

    exitPrice: isOpen ? null : 1.5,

    quantity,

    riskRewardRatio: 1,

    pnl,

    pnlPercent: 0,

    fees: 0,

    currency: "USD",

    feeCurrency: "USD",

    isOpen,

    ...(openedAt ? { openedAt } : {}),

    closedAt,

    holdingDays,

    createdAt: "2026-12-12T09:00:00.000Z",

    updatedAt: "2026-12-12T10:00:00.000Z",

    executions,
  } satisfies Trade;

  return trade;
}

function calculateMetrics(trades: Trade[]) {
  return getDashboardMetrics({
    activityTrades: trades,
    realizedTrades: trades,
  });
}


// =================================================
// CLOSED TRADE VALIDATION
// =================================================

describe("isClosedTrade", () => {
  it("accepts completed winning trades", () => {
    expect(
      isClosedTrade(
        makeTrade({
          id: "win-1",
          pnl: 100,
          status: "WIN",
        })
      )
    ).toBe(true);
  });

  it("accepts completed losing trades", () => {
    expect(
      isClosedTrade(
        makeTrade({
          id: "loss-1",
          pnl: -100,
          status: "LOSS",
        })
      )
    ).toBe(true);
  });

  it("accepts completed breakeven trades", () => {
    expect(
      isClosedTrade(
        makeTrade({
          id: "breakeven-1",
          pnl: 0,
          status: "BREAKEVEN",
        })
      )
    ).toBe(true);
  });

  it("excludes open trades", () => {
    expect(
      isClosedTrade(
        makeTrade({
          id: "open-1",
          pnl: 0,
          status: "OPEN",
          isOpen: true,
        })
      )
    ).toBe(false);
  });
});

// =================================================
// LOGICAL TRADE COUNTING
// =================================================

describe("getDashboardMetrics - logical trade count", () => {
  it("counts multiple FIFO allocations from one closing order as one trade", () => {
    const trades = [
      makeTrade({
        id: "allocation-1",
        brokerOrderId: "ORDER-100",
        contractKey: "QQQ-20261218-C600",
        pnl: 80,
        status: "WIN",
      }),

      makeTrade({
        id: "allocation-2",
        brokerOrderId: "ORDER-100",
        contractKey: "QQQ-20261218-C600",
        pnl: -20,
        status: "LOSS",
      }),
    ];

    const metrics = calculateMetrics(trades);

    expect(metrics.totalTrades).toBe(1);
    expect(metrics.winningTrades).toBe(1);
    expect(metrics.losingTrades).toBe(0);

    // The logical trade P&L is +80 - 20 = +60.
    expect(metrics.avgWin).toBe(60);
    expect(metrics.winRate).toBe(100);
    expect(metrics.expectancy).toBe(60);
    expect(metrics.netPnL).toBe(60);
  });

  it("keeps different option contracts separate when they share an order ID", () => {
    const trades = [
      makeTrade({
        id: "call-1",
        brokerOrderId: "ORDER-SHARED",
        contractKey: "QQQ-20261218-C600",
        pnl: 50,
      }),

      makeTrade({
        id: "put-1",
        brokerOrderId: "ORDER-SHARED",
        contractKey: "QQQ-20261218-P590",
        pnl: -25,
      }),
    ];

    const metrics = calculateMetrics(trades);

    expect(metrics.totalTrades).toBe(2);
    expect(metrics.winningTrades).toBe(1);
    expect(metrics.losingTrades).toBe(1);
    expect(metrics.avgWin).toBe(50);
    expect(metrics.avgLoss).toBe(25);
    expect(metrics.profitFactor).toBe(2);
  });

  it("isolates identical broker order IDs across different accounts", () => {
    const trades = [
      makeTrade({
        id: "account-a",
        account: "ACCOUNT-A",
        brokerOrderId: "ORDER-500",
        contractKey: "QQQ-20261218-C600",
        pnl: 100,
      }),

      makeTrade({
        id: "account-b",
        account: "ACCOUNT-B",
        brokerOrderId: "ORDER-500",
        contractKey: "QQQ-20261218-C600",
        pnl: -50,
      }),
    ];

    const metrics = calculateMetrics(trades);

    expect(metrics.totalTrades).toBe(2);
    expect(metrics.winningTrades).toBe(1);
    expect(metrics.losingTrades).toBe(1);
  });

  it("keeps trades with missing contract keys separate", () => {
    const trades = [
      makeTrade({
        id: "missing-contract-1",
        brokerOrderId: "ORDER-600",
        pnl: 100,
      }),

      makeTrade({
        id: "missing-contract-2",
        brokerOrderId: "ORDER-600",
        pnl: -50,
      }),
    ];

    const metrics = calculateMetrics(trades);

    expect(metrics.totalTrades).toBe(2);
    expect(metrics.winningTrades).toBe(1);
    expect(metrics.losingTrades).toBe(1);
  });
});

// =================================================
// AGGREGATED PERFORMANCE METRICS
// =================================================

describe("getDashboardMetrics - performance metrics", () => {
  it("calculates outcomes and averages from logical trade P&L", () => {
    const trades = [
      // Logical winning trade: +80 - 20 = +60
      makeTrade({
        id: "win-allocation-1",
        brokerOrderId: "ORDER-WIN",
        contractKey: "QQQ-CALL",
        pnl: 80,
        status: "WIN",
      }),

      makeTrade({
        id: "win-allocation-2",
        brokerOrderId: "ORDER-WIN",
        contractKey: "QQQ-CALL",
        pnl: -20,
        status: "LOSS",
      }),

      // Logical losing trade: -15 - 25 = -40
      makeTrade({
        id: "loss-allocation-1",
        brokerOrderId: "ORDER-LOSS",
        contractKey: "QQQ-PUT",
        pnl: -15,
        status: "LOSS",
      }),

      makeTrade({
        id: "loss-allocation-2",
        brokerOrderId: "ORDER-LOSS",
        contractKey: "QQQ-PUT",
        pnl: -25,
        status: "LOSS",
      }),

      // One completed breakeven trade.
      makeTrade({
        id: "breakeven-1",
        brokerOrderId: "ORDER-BE",
        contractKey: "QQQ-CALL-2",
        pnl: 0,
        status: "BREAKEVEN",
      }),
    ];

    const metrics = calculateMetrics(trades);

    expect(metrics.totalTrades).toBe(3);
    expect(metrics.winningTrades).toBe(1);
    expect(metrics.losingTrades).toBe(1);

    expect(metrics.avgWin).toBe(60);
    expect(metrics.avgLoss).toBe(40);

    expect(metrics.profitFactor).toBe(1.5);

    // Existing convention: breakeven trades are
    // excluded from expectancy's win/loss denominator.
    expect(metrics.expectancy).toBe(10);

    // Win rate includes breakeven in total closed trades.
    expect(metrics.winRate).toBeCloseTo(33.333333, 5);
  });

  it("includes breakeven trades in the closed trade count", () => {
    const trades = [
      makeTrade({
        id: "win-1",
        brokerOrderId: "ORDER-WIN",
        pnl: 100,
      }),

      makeTrade({
        id: "breakeven-1",
        brokerOrderId: "ORDER-BE",
        pnl: 0,
      }),
    ];

    const metrics = calculateMetrics(trades);

    expect(metrics.totalTrades).toBe(2);
    expect(metrics.winningTrades).toBe(1);
    expect(metrics.losingTrades).toBe(0);
    expect(metrics.winRate).toBe(50);
  });

  it("preserves net P&L from the original FIFO allocation records", () => {
    const trades = [
      makeTrade({
        id: "allocation-1",
        brokerOrderId: "ORDER-700",
        contractKey: "QQQ-CALL",
        pnl: 80,
      }),

      makeTrade({
        id: "allocation-2",
        brokerOrderId: "ORDER-700",
        contractKey: "QQQ-CALL",
        pnl: -20,
      }),

      makeTrade({
        id: "allocation-3",
        brokerOrderId: "ORDER-701",
        contractKey: "QQQ-PUT",
        pnl: -40,
      }),
    ];

    const metrics = calculateMetrics(trades);

    expect(metrics.totalTrades).toBe(2);

    // Accounting remains the sum of original allocations:
    // 80 - 20 - 40 = 20.
    expect(metrics.netPnL).toBe(20);

    // Daily P&L also continues to use allocation records.
    expect(metrics.bestDay).toBe(20);
    expect(metrics.worstDay).toBe(20);
  });
});

// =================================================
// TRADE DURATION
// =================================================

describe("getDashboardMetrics - average trade duration", () => {
  it("calculates duration once per logical trade, not once per allocation", () => {
    const trades = [
      // Logical trade A: two allocations, 30 minutes.
      makeTrade({
        id: "duration-a-1",
        brokerOrderId: "ORDER-DURATION-A",
        contractKey: "QQQ-CALL",
        pnl: 50,
        openedAt: "2026-12-12T09:00:00.000Z",
        closedAt: "2026-12-12T09:30:00.000Z",
      }),

      makeTrade({
        id: "duration-a-2",
        brokerOrderId: "ORDER-DURATION-A",
        contractKey: "QQQ-CALL",
        pnl: 25,
        openedAt: "2026-12-12T09:00:00.000Z",
        closedAt: "2026-12-12T09:30:00.000Z",
      }),

      // Logical trade B: 90 minutes.
      makeTrade({
        id: "duration-b-1",
        brokerOrderId: "ORDER-DURATION-B",
        contractKey: "QQQ-PUT",
        pnl: 100,
        openedAt: "2026-12-12T09:00:00.000Z",
        closedAt: "2026-12-12T10:30:00.000Z",
      }),
    ];

    const metrics = calculateMetrics(trades);

    // (30 + 90) / 2 = 60 minutes.
    // Counting allocations separately would produce 50.
    expect(
      metrics.averageTradeDurationMinutes
    ).toBe(60);
  });

  it("uses holdingDays when timestamps are unavailable", () => {
    const trades = [
      makeTrade({
        id: "holding-1",
        brokerOrderId: "ORDER-HOLDING-1",
        contractKey: "QQQ-CALL",
        pnl: 50,
        holdingDays: 1,
        withoutTimestamps: true,
      }),

      makeTrade({
        id: "holding-2",
        brokerOrderId: "ORDER-HOLDING-2",
        contractKey: "QQQ-PUT",
        pnl: 75,
        holdingDays: 3,
        withoutTimestamps: true,
      }),
    ];

    const metrics = calculateMetrics(trades);

    // Average holding duration: (1 + 3) / 2 days.
    expect(
      metrics.averageTradeDurationMinutes
    ).toBe(2 * 24 * 60);
  });
});

// =================================================
// ACTIVITY METRICS
// =================================================

describe("getDashboardMetrics - activity metrics", () => {
  it("counts logical trades when determining the most traded symbol", () => {
    const trades = [
      // QQQ: two distinct logical trades.
      makeTrade({
        id: "qqq-1",
        ticker: "QQQ",
        brokerOrderId: "QQQ-ORDER-1",
        contractKey: "QQQ-CALL",
        pnl: 50,
      }),

      makeTrade({
        id: "qqq-2",
        ticker: "QQQ",
        brokerOrderId: "QQQ-ORDER-2",
        contractKey: "QQQ-PUT",
        pnl: 30,
      }),

      // MSFT: three allocation rows, but one logical trade.
      makeTrade({
        id: "msft-1",
        ticker: "MSFT",
        brokerOrderId: "MSFT-ORDER-1",
        contractKey: "MSFT-STOCK",
        pnl: 20,
      }),

      makeTrade({
        id: "msft-2",
        ticker: "MSFT",
        brokerOrderId: "MSFT-ORDER-1",
        contractKey: "MSFT-STOCK",
        pnl: 10,
      }),

      makeTrade({
        id: "msft-3",
        ticker: "MSFT",
        brokerOrderId: "MSFT-ORDER-1",
        contractKey: "MSFT-STOCK",
        pnl: 5,
      }),
    ];

    const metrics = calculateMetrics(trades);

    // Logical frequency:
    // QQQ = 2 trades
    // MSFT = 1 trade
    //
    // Raw allocation frequency would incorrectly
    // make MSFT appear most traded.
    expect(metrics.mostTradedSymbol).toBe("QQQ");
  });

  it("excludes open trades from realized metrics", () => {
    const trades = [
      makeTrade({
        id: "closed-1",
        brokerOrderId: "CLOSED-ORDER",
        contractKey: "QQQ-CALL",
        pnl: 100,
        status: "WIN",
      }),

      makeTrade({
        id: "open-1",
        ticker: "MSFT",
        brokerOrderId: "OPEN-ORDER",
        contractKey: "MSFT-STOCK",
        pnl: 0,
        status: "OPEN",
        isOpen: true,
      }),
    ];

    const metrics = calculateMetrics(trades);

    expect(metrics.totalTrades).toBe(1);
    expect(metrics.winningTrades).toBe(1);
    expect(metrics.losingTrades).toBe(0);
    expect(metrics.netPnL).toBe(100);
  });

  it("returns zero-valued performance metrics for empty input", () => {
    const metrics = calculateMetrics([]);

    expect(metrics.totalTrades).toBe(0);
    expect(metrics.winningTrades).toBe(0);
    expect(metrics.losingTrades).toBe(0);
    expect(metrics.winRate).toBe(0);
    expect(metrics.netPnL).toBe(0);
    expect(metrics.avgWin).toBe(0);
    expect(metrics.avgLoss).toBe(0);
    expect(metrics.profitFactor).toBe(0);
    expect(metrics.expectancy).toBe(0);
    expect(metrics.averageTradeDurationMinutes).toBe(0);
    expect(metrics.mostTradedSymbol).toBe("");
  });
});