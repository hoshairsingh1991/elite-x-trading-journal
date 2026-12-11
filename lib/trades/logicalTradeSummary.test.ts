
import { describe, expect, it } from "vitest";

import type {
  NormalizedExecution,
  Trade,
} from "@/types/trade";

import {
  groupTradesByLogicalOrder,
  summarizeLogicalTradeGroup,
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

function createClosedTrade(
  id: string,
  entryPrice: number,
  exitPrice: number,
  quantity: number,
  pnl: number,
  fees: number,
  openedAt: string,
  closedAt: string
): Trade {

  const entryExecution =
    createExecution(`${id}-entry`);

  const exitExecution =
    createExecution(`${id}-exit`, {
      brokerOrderId: "CLOSING-ORDER-100",
      action: "SELL",
    });

  return {
    id,
    ticker: "QQQ",
    contract: "QQQ OPTION",
    contractKey: "QQQ-OPTION",
    executions: [
      entryExecution,
      exitExecution,
    ],
    side: "LONG",
    status: pnl > 0 ? "WIN" : "LOSS",
    date: "2026-12-10",
    entryPrice,
    exitPrice,
    quantity,
    pnl,
    fees,
    entryFees: fees / 2,
    exitFees: fees / 2,
    currency: "USD",
    account: "U18458305",
    isOpen: false,
    openedAt,
    closedAt,
  } as Trade;
}

describe("summarizeLogicalTradeGroup", () => {

  it("aggregates FIFO financial values without recalculating P&L", () => {

    const allocations = [
      createClosedTrade(
        "allocation-1",
        1,
        3,
        1,
        10,
        1,
        "2026-12-10T14:30:00.000Z",
        "2026-12-10T14:35:00.000Z"
      ),

      createClosedTrade(
        "allocation-2",
        2,
        4,
        2,
        20,
        2,
        "2026-12-10T14:31:00.000Z",
        "2026-12-10T14:36:00.000Z"
      ),
    ];

    const groups =
      groupTradesByLogicalOrder(
        allocations
      );

    expect(groups).toHaveLength(1);

    const summary =
      summarizeLogicalTradeGroup(
        groups[0]
      );

    expect(summary.quantity).toBe(3);

    expect(summary.entryPrice).toBeCloseTo(
      5 / 3,
      10
    );

    expect(summary.exitPrice).toBeCloseTo(
      11 / 3,
      10
    );

    expect(summary.pnl).toBe(30);
    expect(summary.fees).toBe(3);
    expect(summary.entryFees).toBe(1.5);
    expect(summary.exitFees).toBe(1.5);

    expect(summary.openedAt).toBe(
      "2026-12-10T14:30:00.000Z"
    );

    expect(summary.closedAt).toBe(
      "2026-12-10T14:36:00.000Z"
    );

    expect(summary.isOpen).toBe(false);
    expect(summary.status).toBe("WIN");
  });

});
