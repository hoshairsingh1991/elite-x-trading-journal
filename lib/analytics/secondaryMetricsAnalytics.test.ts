
import { describe, expect, it } from "vitest";

import type {
  NormalizedExecution,
  Trade,
} from "@/types/trade";

import {
  calculateActiveTradingDays,
  calculateMostTradedTicker,
  generateSecondaryMetricsAnalytics,
} from "@/lib/analytics/secondaryMetricsAnalytics";

// =================================================
// EXECUTION FIXTURE
// =================================================

function createExecution(
  id: string,
  overrides: Partial<NormalizedExecution> = {}
): NormalizedExecution {
  return {
    id,
    date: "2026-12-12",
    executionTimestamp: "2026-12-12T14:30:00.000Z",
    ticker: "QQQ",
    contract: "QQQ OPTION",
    contractKey: "QQQ_20261212_600_C",
    action: "BUY",
    quantity: 1,
    executionPrice: 1,
    executionValue: 100,
    fees: 0,
    currency: "USD",
    account: "U18458305",
    assetType: "OPT",
    multiplier: 100,
    ...overrides,
  };
}

// =================================================
// TRADE FIXTURE
// =================================================

interface TradeFixtureOptions {
  isOpen?: boolean;
  date?: string;
  closedAt?: string | null;
}

function createTrade(
  id: string,
  executions: NormalizedExecution[],
  options: TradeFixtureOptions = {}
): Trade {
  const isOpen = options.isOpen ?? false;

  const firstExecution = executions[0];
  const lastExecution = executions[executions.length - 1];

  const relevantExecution = isOpen
    ? firstExecution
    : lastExecution ?? firstExecution;

  const date =
    options.date ??
    relevantExecution?.date ??
    "2026-12-12";

  const closedAt =
    options.closedAt !== undefined
      ? options.closedAt
      : isOpen
        ? null
        : date;

  return {
    id,
    ticker: relevantExecution?.ticker ?? "QQQ",
    contract: relevantExecution?.contract ?? "QQQ OPTION",
    contractKey: relevantExecution?.contractKey,
    executions,
    side: "LONG",
    status: isOpen ? "OPEN" : "WIN",
    date,
    entryPrice: firstExecution?.executionPrice ?? 1,
    exitPrice: isOpen
      ? null
      : lastExecution?.executionPrice ?? null,
    quantity: 1,
    pnl: 0,
    fees: 0,
    currency: "USD",
    account: relevantExecution?.account ?? "U18458305",
    isOpen,
    closedAt,
    createdAt: date,
    updatedAt: date,
  };
}

// =================================================
// MOST TRADED TICKER
// =================================================

describe("calculateMostTradedTicker", () => {
  it("counts multiple FIFO allocations from the same closing order once", () => {
    const trades = [
      createTrade("allocation-1", [
        createExecution("entry-1"),
        createExecution("exit-1", {
          brokerOrderId: "ORDER-100",
          action: "SELL",
        }),
      ]),

      createTrade("allocation-2", [
        createExecution("entry-2"),
        createExecution("exit-2", {
          brokerOrderId: "ORDER-100",
          action: "SELL",
        }),
      ]),
    ];

    expect(calculateMostTradedTicker(trades)).toEqual({
      ticker: "QQQ",
      tradeCount: 1,
    });
  });

  it("counts different option contracts from the same order separately", () => {
    const trades = [
      createTrade("allocation-1", [
        createExecution("exit-1", {
          brokerOrderId: "ORDER-100",
          action: "SELL",
          contractKey: "QQQ_20261212_600_C",
        }),
      ]),

      createTrade("allocation-2", [
        createExecution("exit-2", {
          brokerOrderId: "ORDER-100",
          action: "SELL",
          contractKey: "QQQ_20261212_590_P",
        }),
      ]),
    ];

    expect(calculateMostTradedTicker(trades)).toEqual({
      ticker: "QQQ",
      tradeCount: 2,
    });
  });

  it("counts separately submitted closing orders separately", () => {
    const trades = [
      createTrade("allocation-1", [
        createExecution("exit-1", {
          brokerOrderId: "EXIT-ORDER-1",
          action: "SELL",
        }),
      ]),

      createTrade("allocation-2", [
        createExecution("exit-2", {
          brokerOrderId: "EXIT-ORDER-2",
          action: "SELL",
        }),
      ]),
    ];

    expect(calculateMostTradedTicker(trades)).toEqual({
      ticker: "QQQ",
      tradeCount: 2,
    });
  });

  it("does not combine identical order IDs across different accounts", () => {
    const trades = [
      createTrade("account-a-trade", [
        createExecution("exit-1", {
          brokerOrderId: "ORDER-100",
          account: "ACCOUNT-A",
        }),
      ]),

      createTrade("account-b-trade", [
        createExecution("exit-2", {
          brokerOrderId: "ORDER-100",
          account: "ACCOUNT-B",
        }),
      ]),
    ];

    expect(calculateMostTradedTicker(trades)).toEqual({
      ticker: "QQQ",
      tradeCount: 2,
    });
  });

  it("keeps open and closed trades separate", () => {
    const trades = [
      createTrade(
        "closed-trade",
        [
          createExecution("closed-exit", {
            brokerOrderId: "ORDER-100",
            action: "SELL",
          }),
        ]
      ),

      createTrade(
        "open-trade",
        [
          createExecution("open-entry", {
            brokerOrderId: "ORDER-100",
            action: "BUY",
          }),
        ],
        { isOpen: true }
      ),
    ];

    expect(calculateMostTradedTicker(trades)).toEqual({
      ticker: "QQQ",
      tradeCount: 2,
    });
  });

  it("keeps records with missing contract keys separate", () => {
    const trades = [
      createTrade("allocation-1", [
        createExecution("exit-1", {
          brokerOrderId: "ORDER-100",
          action: "SELL",
          contractKey: undefined,
        }),
      ]),

      createTrade("allocation-2", [
        createExecution("exit-2", {
          brokerOrderId: "ORDER-100",
          action: "SELL",
          contractKey: undefined,
        }),
      ]),
    ];

    expect(calculateMostTradedTicker(trades)).toEqual({
      ticker: "QQQ",
      tradeCount: 2,
    });
  });

  it("returns an empty result when no trades exist", () => {
    expect(calculateMostTradedTicker([])).toEqual({
      ticker: "--",
      tradeCount: 0,
    });
  });
});

// =================================================
// ACTIVE TRADING DAYS
// =================================================

describe("calculateActiveTradingDays", () => {
  it("counts distinct trading dates rather than allocation rows", () => {
    const trades = [
      createTrade("allocation-1", [
        createExecution("exit-1"),
      ], {
        closedAt: "2026-12-12T14:00:00.000Z",
      }),

      createTrade("allocation-2", [
        createExecution("exit-2"),
      ], {
        closedAt: "2026-12-12T15:00:00.000Z",
      }),

      createTrade("allocation-3", [
        createExecution("exit-3"),
      ], {
        closedAt: "2026-12-13T14:00:00.000Z",
      }),
    ];

    expect(calculateActiveTradingDays(trades)).toBe(2);
  });

  it("returns zero when there are no trades", () => {
    expect(calculateActiveTradingDays([])).toBe(0);
  });
});

// =================================================
// SECONDARY METRICS INTEGRATION
// =================================================

describe("generateSecondaryMetricsAnalytics", () => {
  it("uses logical trade counts for Most Traded and Trade Frequency", () => {
    const trades = [
      // Two allocations from one QQQ call closing order.
      createTrade("allocation-1", [
        createExecution("entry-1"),
        createExecution("exit-1", {
          brokerOrderId: "ORDER-1",
          action: "SELL",
          contractKey: "QQQ_20261212_600_C",
        }),
      ]),

      createTrade("allocation-2", [
        createExecution("entry-2"),
        createExecution("exit-2", {
          brokerOrderId: "ORDER-1",
          action: "SELL",
          contractKey: "QQQ_20261212_600_C",
        }),
      ]),

      // Different option contract, same broker order.
      createTrade("allocation-3", [
        createExecution("entry-3"),
        createExecution("exit-3", {
          brokerOrderId: "ORDER-1",
          action: "SELL",
          contractKey: "QQQ_20261212_590_P",
        }),
      ]),

      // Separate QQQ closing order.
      createTrade("allocation-4", [
        createExecution("entry-4"),
        createExecution("exit-4", {
          brokerOrderId: "ORDER-2",
          action: "SELL",
          contractKey: "QQQ_20261212_600_C",
          date: "2026-12-13",
        }),
      ], {
        date: "2026-12-13",
        closedAt: "2026-12-13",
      }),

      // Separate SPY trade.
      createTrade("allocation-5", [
        createExecution("spy-entry", {
          ticker: "SPY",
          contractKey: "SPY_20261212_600_C",
        }),
        createExecution("spy-exit", {
          ticker: "SPY",
          brokerOrderId: "ORDER-3",
          action: "SELL",
          contractKey: "SPY_20261212_600_C",
          date: "2026-12-13",
        }),
      ], {
        date: "2026-12-13",
        closedAt: "2026-12-13",
      }),
    ];

    const result = generateSecondaryMetricsAnalytics(trades);

    expect(result).toEqual({
      mostTradedTicker: "QQQ",
      mostTradedTradeCount: 3,
      activeTradingDays: 2,
      tradeFrequency: 2,
    });
  });

  it("preserves the active-day denominator when allocations span multiple dates", () => {
    const trades = [
      createTrade("allocation-1", [
        createExecution("exit-1", {
          brokerOrderId: "ORDER-1",
          action: "SELL",
        }),
      ], {
        closedAt: "2026-12-12",
      }),

      createTrade("allocation-2", [
        createExecution("exit-2", {
          brokerOrderId: "ORDER-1",
          action: "SELL",
        }),
      ], {
        closedAt: "2026-12-13",
        date: "2026-12-13",
      }),
    ];

    const result = generateSecondaryMetricsAnalytics(trades);

    expect(result.mostTradedTradeCount).toBe(1);
    expect(result.activeTradingDays).toBe(2);
    expect(result.tradeFrequency).toBe(0.5);
  });

  it("returns zero metrics when there are no trades", () => {
    expect(generateSecondaryMetricsAnalytics([])).toEqual({
      mostTradedTicker: "--",
      mostTradedTradeCount: 0,
      tradeFrequency: 0,
      activeTradingDays: 0,
    });
  });
});
