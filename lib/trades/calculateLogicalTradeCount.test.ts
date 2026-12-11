
import { describe, expect, it } from "vitest";

import type {
  NormalizedExecution,
  Trade,
} from "@/types/trade";

import {
  calculateLogicalTradeCount,
} from "./calculateLogicalTradeCount";

function createExecution(
  id: string,
  overrides: Partial<NormalizedExecution> = {}
): NormalizedExecution {

  return {
    id,
    date: "2026-12-10",
    executionTimestamp: "2026-12-10T14:30:00.000Z",
    ticker: "QQQ",
    contract: "QQQ OPTION",
    contractKey: "QQQ-OPTION",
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

function createTrade(
  id: string,
  executions: NormalizedExecution[],
  isOpen = false
): Trade {

  const firstExecution =
    executions[0];

  const lastExecution =
    executions[executions.length - 1];

  const relevantExecution =
    isOpen
      ? firstExecution
      : lastExecution;

  return {
    id,
    ticker: relevantExecution?.ticker ?? "QQQ",
    contract: relevantExecution?.contract ?? "QQQ OPTION",
    contractKey: relevantExecution?.contractKey,
    executions,
    side: "LONG",
    status: isOpen ? "OPEN" : "WIN",
    date: relevantExecution?.date ?? "2026-12-10",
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
  } as Trade;
}

describe("calculateLogicalTradeCount", () => {

  it("counts multiple FIFO allocations from the same closing order once", () => {

    const trades = [
      createTrade("allocation-1", [
        createExecution("entry-1"),
        createExecution("close-fill-1", {
          brokerOrderId: "ORDER-100",
          action: "SELL",
        }),
      ]),

      createTrade("allocation-2", [
        createExecution("entry-2"),
        createExecution("close-fill-2", {
          brokerOrderId: "ORDER-100",
          action: "SELL",
        }),
      ]),
    ];

    expect(
      calculateLogicalTradeCount(trades)
    ).toBe(1);
  });

  it("counts separately submitted closing orders separately", () => {

    const sharedEntry =
      createExecution("entry-fill", {
        brokerOrderId: "ENTRY-ORDER",
      });

    const trades = [
      createTrade("trade-1", [
        sharedEntry,
        createExecution("exit-1", {
          brokerOrderId: "EXIT-ORDER-1",
          action: "SELL",
        }),
      ]),

      createTrade("trade-2", [
        sharedEntry,
        createExecution("exit-2", {
          brokerOrderId: "EXIT-ORDER-2",
          action: "SELL",
        }),
      ]),
    ];

    expect(
      calculateLogicalTradeCount(trades)
    ).toBe(2);
  });

  it("groups open position fills from the same opening order", () => {

    const trades = [
      createTrade("open-1", [
        createExecution("open-fill-1", {
          brokerOrderId: "OPEN-ORDER-1",
        }),
      ], true),

      createTrade("open-2", [
        createExecution("open-fill-2", {
          brokerOrderId: "OPEN-ORDER-1",
        }),
      ], true),
    ];

    expect(
      calculateLogicalTradeCount(trades)
    ).toBe(1);
  });

  it("does not combine identical order IDs across different accounts", () => {

    const trades = [
      createTrade("account-1-trade", [
        createExecution("exit-1", {
          brokerOrderId: "ORDER-100",
          account: "ACCOUNT-A",
        }),
      ]),

      createTrade("account-2-trade", [
        createExecution("exit-2", {
          brokerOrderId: "ORDER-100",
          account: "ACCOUNT-B",
        }),
      ]),
    ];

    expect(
      calculateLogicalTradeCount(trades)
    ).toBe(2);
  });

  it("preserves separate manual partial exits", () => {

    const manualEntry =
      createExecution("manual-entry", {
        contractKey: "MANUAL-LIFECYCLE-1",
      });

    const manualExit1 =
      createExecution("manual-exit-1", {
        contractKey: "MANUAL-LIFECYCLE-1",
        action: "SELL",
      });

    const manualExit2 =
      createExecution("manual-exit-2", {
        contractKey: "MANUAL-LIFECYCLE-1",
        action: "SELL",
      });

    const trades = [
      createTrade("manual-allocation-1", [
        manualEntry,
        manualExit1,
      ]),

      createTrade("manual-allocation-2", [
        manualEntry,
        manualExit1,
      ]),

      createTrade("manual-allocation-3", [
        manualEntry,
        manualExit2,
      ]),
    ];

    expect(
      calculateLogicalTradeCount(trades)
    ).toBe(2);
  });

  it("counts legacy trades without executions individually", () => {

    const trades = [
      createTrade("legacy-trade-1", []),
      createTrade("legacy-trade-2", []),
    ];

    expect(
      calculateLogicalTradeCount(trades)
    ).toBe(2);
  });

});
