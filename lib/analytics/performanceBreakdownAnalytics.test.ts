import { describe, expect, it } from "vitest";

import type {
  NormalizedExecution,
  Trade,
} from "@/types/trade";

import {
  generatePerformanceBreakdownAnalytics,
} from "./performanceBreakdownAnalytics";

// =================================================
// TEST TRADE BUILDER
// =================================================

function makeTrade(
  overrides: Partial<Trade> = {}
): Trade {
  return {
    id: "test-trade-001",
    ticker: "QQQ",
    side: "LONG",
    status: "WIN",
    date: "2026-11-16",
    entryPrice: 1.00,
    exitPrice: 2.00,
    quantity: 1,
    pnl: 100,
    fees: 0,
    currency: "USD",
    feeCurrency: "USD",
    isOpen: false,
    openedAt: "2026-11-16T09:30:00",
    closedAt: "2026-11-16T09:35:00",
    createdAt: "2026-11-16T09:30:00",
    updatedAt: "2026-11-16T09:35:00",
    ...overrides,
  };
}

// =================================================
// NORMALIZED EXECUTION BUILDER
// =================================================

function makeExecution(
  id: string,
  overrides: Partial<NormalizedExecution> = {}
): NormalizedExecution {
  return {
    id,
    brokerExecutionId: `EXEC-${id}`,
    date: "2026-11-16",
    executionTimestamp: "2026-11-16T14:30:00.000Z",
    ticker: "AAPL",
    contract: "AAPL",
    contractKey: "AAPL",
    action: "BUY",
    quantity: 1,
    executionPrice: 100,
    executionValue: 100,
    fees: 0,
    currency: "USD",
    feeCurrency: "USD",
    account: "ACCOUNT-A",
    assetType: "Stocks",
    multiplier: 1,
    ...overrides,
  };
}

// =================================================
// CLOSED FIFO ALLOCATION BUILDER
// =================================================

interface ClosedAllocationOptions {
  id: string;
  orderId: string;
  contractKey: string;
  ticker?: string;
  contract?: string;
  assetType?: string;
  account?: string;
  pnl?: number;
  fees?: number;
  date?: string;
}

function makeClosedAllocationTrade(
  options: ClosedAllocationOptions
): Trade {
  const {
    id,
    orderId,
    contractKey,
    ticker = "AAPL",
    contract = "AAPL",
    assetType = "Stocks",
    account = "ACCOUNT-A",
    pnl = 100,
    fees = 1,
    date = "2026-11-16",
  } = options;

  const entryExecution =
    makeExecution(`${id}-entry`, {
      brokerOrderId: `ENTRY-${id}`,
      date,
      executionTimestamp: `${date}T14:30:00.000Z`,
      ticker,
      contract,
      contractKey,
      account,
      assetType,
      action: "BUY",
    });

  const exitExecution =
    makeExecution(`${id}-exit`, {
      brokerOrderId: orderId,
      date,
      executionTimestamp: `${date}T14:35:00.000Z`,
      ticker,
      contract,
      contractKey,
      account,
      assetType,
      action: "SELL",
    });

  return makeTrade({
    id,
    ticker,
    contract,
    contractKey,
    executions: [
      entryExecution,
      exitExecution,
    ],
    side: "LONG",
    account,
    assetType,
    status:
      pnl > 0
        ? "WIN"
        : pnl < 0
          ? "LOSS"
          : "BREAKEVEN",
    date,
    entryPrice: 100,
    exitPrice: 101,
    quantity: 1,
    pnl,
    fees,
    isOpen: false,
    openedAt: `${date}T14:30:00.000Z`,
    closedAt: `${date}T14:35:00.000Z`,
  });
}

// =================================================
// OPEN FIFO ALLOCATION BUILDER
// =================================================

function makeOpenAllocationTrade(options: {
  id: string;
  orderId: string;
  contractKey: string;
  ticker?: string;
  contract?: string;
  assetType?: string;
  account?: string;
}): Trade {
  const {
    id,
    orderId,
    contractKey,
    ticker = "AAPL",
    contract = "AAPL",
    assetType = "Stocks",
    account = "ACCOUNT-A",
  } = options;

  const execution =
    makeExecution(`${id}-open`, {
      brokerOrderId: orderId,
      ticker,
      contract,
      contractKey,
      account,
      assetType,
      action: "BUY",
    });

  return makeTrade({
    id,
    ticker,
    contract,
    contractKey,
    executions: [execution],
    side: "LONG",
    account,
    assetType,
    status: "OPEN",
    date: execution.date,
    entryPrice: 100,
    exitPrice: null,
    quantity: 1,
    pnl: 0,
    fees: 0,
    isOpen: true,
    openedAt: execution.executionTimestamp,
    closedAt: undefined,
  });
}

// =================================================
// PERFORMANCE BREAKDOWN — SIGNED COMMISSIONS
// =================================================

describe("generatePerformanceBreakdownAnalytics — signed commissions", () => {
  it("reconstructs gross P&L correctly when commission credits exceed expenses", () => {
    const trades = [
      makeTrade({
        pnl: 102,
        fees: -2,
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    expect(result.commissions).toBe(-2);
    expect(result.realizedCommissions).toBe(-2);
    expect(result.netTradingPnL).toBe(102);
    expect(result.grossPnL).toBe(100);
  });

  it("reconstructs gross P&L correctly when commission expenses exceed credits", () => {
    const trades = [
      makeTrade({
        pnl: 98,
        fees: 2,
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    expect(result.commissions).toBe(2);
    expect(result.realizedCommissions).toBe(2);
    expect(result.netTradingPnL).toBe(98);
    expect(result.grossPnL).toBe(100);
  });

  it("excludes open-position commissions from realized commissions", () => {
    const trades = [
      makeTrade({
        id: "closed-trade",
        fees: 2,
        isOpen: false,
        status: "WIN",
      }),

      makeTrade({
        id: "open-trade",
        fees: 5,
        isOpen: true,
        status: "OPEN",
        closedAt: undefined,
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    expect(result.commissions).toBe(7);
    expect(result.realizedCommissions).toBe(2);
  });
});

// =================================================
// PERFORMANCE BREAKDOWN — LOGICAL TRADE COUNTS
// =================================================

describe("generatePerformanceBreakdownAnalytics — logical trade counts", () => {
  it("counts FIFO allocations from the same closing order once across all views", () => {
    const trades = [
      makeClosedAllocationTrade({
        id: "allocation-1",
        orderId: "EXIT-100",
        contractKey: "AAPL",
        pnl: 60,
        fees: 0.5,
      }),

      makeClosedAllocationTrade({
        id: "allocation-2",
        orderId: "EXIT-100",
        contractKey: "AAPL",
        pnl: 40,
        fees: 0.5,
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    const mixRow =
      result.mixRows.find(
        (row) => row.key === "stocks"
      );

    const weekdayRow =
      result.weekdayRows.find(
        (row) => row.day === "Monday"
      );

    const symbolRow =
      result.symbolRows.find(
        (row) => row.symbol === "AAPL"
      );

    expect(mixRow?.leftTrades).toBe(1);
    expect(mixRow?.leftCompletedTrades).toBe(1);
    expect(mixRow?.leftPnl).toBe(100);
    expect(mixRow?.leftCommissions).toBe(1);
    expect(mixRow?.leftWinRate).toBe(100);

    expect(weekdayRow?.trades).toBe(1);
    expect(weekdayRow?.pnl).toBe(100);
    expect(weekdayRow?.commissions).toBe(1);
    expect(weekdayRow?.winRate).toBe(100);

    expect(symbolRow?.trades).toBe(1);
    expect(symbolRow?.pnl).toBe(100);
    expect(symbolRow?.commissions).toBe(1);
    expect(symbolRow?.winRate).toBe(100);
  });

  it("counts separately submitted closing orders separately", () => {
    const trades = [
      makeClosedAllocationTrade({
        id: "trade-1",
        orderId: "EXIT-100",
        contractKey: "AAPL",
      }),

      makeClosedAllocationTrade({
        id: "trade-2",
        orderId: "EXIT-200",
        contractKey: "AAPL",
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    expect(
      result.mixRows.find(
        (row) => row.key === "stocks"
      )?.leftTrades
    ).toBe(2);

    expect(
      result.weekdayRows.find(
        (row) => row.day === "Monday"
      )?.trades
    ).toBe(2);

    expect(
      result.symbolRows.find(
        (row) => row.symbol === "AAPL"
      )?.trades
    ).toBe(2);
  });

  it("keeps different option contracts separate under the same order ID", () => {
    const trades = [
      makeClosedAllocationTrade({
        id: "call-trade",
        orderId: "COMBO-100",
        contractKey: "QQQ_2026-12-18_C_480",
        contract: "QQQ 18 DEC 2026 480 CALL",
        ticker: "QQQ",
        assetType: "Options",
      }),

      makeClosedAllocationTrade({
        id: "put-trade",
        orderId: "COMBO-100",
        contractKey: "QQQ_2026-12-18_P_450",
        contract: "QQQ 18 DEC 2026 450 PUT",
        ticker: "QQQ",
        assetType: "Options",
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    const optionsRow =
      result.mixRows.find(
        (row) => row.key === "options"
      );

    expect(optionsRow?.leftTrades).toBe(1);
    expect(optionsRow?.rightTrades).toBe(1);

    expect(
      result.weekdayRows.find(
        (row) => row.day === "Monday"
      )?.trades
    ).toBe(2);

    expect(
      result.symbolRows.find(
        (row) => row.symbol === "QQQ"
      )?.trades
    ).toBe(2);
  });

  it("keeps identical order IDs separate across accounts", () => {
    const trades = [
      makeClosedAllocationTrade({
        id: "account-a-trade",
        orderId: "EXIT-100",
        contractKey: "AAPL",
        account: "ACCOUNT-A",
      }),

      makeClosedAllocationTrade({
        id: "account-b-trade",
        orderId: "EXIT-100",
        contractKey: "AAPL",
        account: "ACCOUNT-B",
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    expect(
      result.symbolRows.find(
        (row) => row.symbol === "AAPL"
      )?.trades
    ).toBe(2);
  });

  it("counts open allocations logically in Mix and Symbol but excludes them from Weekday", () => {
    const trades = [
      makeOpenAllocationTrade({
        id: "open-1",
        orderId: "OPEN-100",
        contractKey: "AAPL",
      }),

      makeOpenAllocationTrade({
        id: "open-2",
        orderId: "OPEN-100",
        contractKey: "AAPL",
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    expect(
      result.mixRows.find(
        (row) => row.key === "stocks"
      )?.leftTrades
    ).toBe(1);

    expect(
      result.symbolRows.find(
        (row) => row.symbol === "AAPL"
      )?.trades
    ).toBe(1);

    expect(
      result.weekdayRows.every(
        (row) => row.trades === 0
      )
    ).toBe(true);
  });

  it("calculates Win Rate from aggregate logical trade P&L", () => {
    const trades = [
      makeClosedAllocationTrade({
        id: "winning-allocation",
        orderId: "EXIT-100",
        contractKey: "AAPL",
        pnl: 100,
      }),

      makeClosedAllocationTrade({
        id: "losing-allocation",
        orderId: "EXIT-100",
        contractKey: "AAPL",
        pnl: -40,
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    expect(
      result.mixRows.find(
        (row) => row.key === "stocks"
      )?.leftWinRate
    ).toBe(100);

    expect(
      result.weekdayRows.find(
        (row) => row.day === "Monday"
      )?.winRate
    ).toBe(100);

    expect(
      result.symbolRows.find(
        (row) => row.symbol === "AAPL"
      )?.winRate
    ).toBe(100);
  });

  it("preserves allocation P&L and commissions on their original weekdays while counting the logical trade on its latest closing weekday", () => {
    const trades = [
      makeClosedAllocationTrade({
        id: "monday-allocation",
        orderId: "EXIT-MULTIDAY",
        contractKey: "AAPL",
        date: "2026-11-16",
        pnl: 60,
        fees: 0.5,
      }),

      makeClosedAllocationTrade({
        id: "tuesday-allocation",
        orderId: "EXIT-MULTIDAY",
        contractKey: "AAPL",
        date: "2026-11-17",
        pnl: 40,
        fees: 0.5,
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    const monday =
      result.weekdayRows.find(
        (row) => row.day === "Monday"
      );

    const tuesday =
      result.weekdayRows.find(
        (row) => row.day === "Tuesday"
      );

    expect(monday?.trades).toBe(0);
    expect(monday?.pnl).toBe(60);
    expect(monday?.commissions).toBe(0.5);

    expect(tuesday?.trades).toBe(1);
    expect(tuesday?.pnl).toBe(40);
    expect(tuesday?.commissions).toBe(0.5);
    expect(tuesday?.winRate).toBe(100);
  });

  it("keeps legacy trades without executions as separate trades", () => {
    const trades = [
      makeTrade({
        id: "legacy-trade-1",
        ticker: "AAPL",
        assetType: "Stocks",
      }),

      makeTrade({
        id: "legacy-trade-2",
        ticker: "AAPL",
        assetType: "Stocks",
      }),
    ];

    const result =
      generatePerformanceBreakdownAnalytics(trades);

    expect(
      result.mixRows.find(
        (row) => row.key === "stocks"
      )?.leftTrades
    ).toBe(2);

    expect(
      result.symbolRows.find(
        (row) => row.symbol === "AAPL"
      )?.trades
    ).toBe(2);
  });
});