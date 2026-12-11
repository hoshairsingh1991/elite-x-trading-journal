
import { describe, expect, it } from "vitest";
import { parseIBKRCsv } from "./ibkrParser";

// =================================================
// TEST CSV BUILDER
// =================================================

interface ExecutionCsvOptions {
  orderId?: string;
  price?: string;
  quantity?: string;
  netCash?: string;
}

function createExecutionCsv(
  commission: string,
  execId: string,
  options?: ExecutionCsvOptions
): string {
  const headers = [
    "LevelOfDetail",
    "ClientAccountID",
    "Date/Time",
    "UnderlyingSymbol",
    "Symbol",
    "Description",
    "T. Price",
    "Quantity",
    "NetCash",
    "Commission",
    "Multiplier",
    "CurrencyPrimary",
    "CommissionCurrency",
    "Buy/Sell",
    "AssetClass",
    "ExecID",
  ];

  const values = [
    "EXECUTION",
    "U123",
    "20261111 09:30:00",
    "QQQ",
    "QQQ",
    "QQQ 11NOV26 688 C",
    options?.price ?? "1.95",
    options?.quantity ?? "2",
    options?.netCash ?? "-390",
    commission,
    "100",
    "USD",
    "USD",
    "BUY",
    "OPT",
    execId,
  ];

  // Include OrderID only when explicitly provided.
  if (options?.orderId !== undefined) {
    headers.push("OrderID");
    values.push(options.orderId);
  }

  return [
    headers.join(","),
    values.join(","),
  ].join("\n");
}

// =================================================
// IBKR COMMISSION NORMALIZATION TESTS
// =================================================

describe("parseIBKRCsv — commission normalization", () => {
  it("converts negative IBKR commissions into positive Elite X fees", async () => {
    const csv = createExecutionCsv(
      "-1.045142",
      "exec-precision-001"
    );

    const executions = await parseIBKRCsv(csv);

    expect(executions).toHaveLength(1);

    expect(executions[0].brokerExecutionId).toBe(
      "exec-precision-001"
    );

    expect(executions[0].quantity).toBe(2);

    expect(executions[0].fees).toBe(1.045142);
  });

  it("converts positive IBKR commissions into negative Elite X fees (credits)", async () => {
    const csv = createExecutionCsv(
      "1.045142",
      "exec-credit-001"
    );

    const executions = await parseIBKRCsv(csv);

    expect(executions).toHaveLength(1);

    expect(executions[0].brokerExecutionId).toBe(
      "exec-credit-001"
    );

    expect(executions[0].quantity).toBe(2);

    expect(executions[0].fees).toBe(-1.045142);
  });
});

// =================================================
// IBKR BROKER ORDER ID TESTS
// =================================================

describe("parseIBKRCsv — broker order identity", () => {
  it("maps IBKR OrderID to brokerOrderId", async () => {
    const csv = createExecutionCsv(
      "-1.00",
      "exec-order-001",
      {
        orderId: "428719404",
      }
    );

    const executions = await parseIBKRCsv(csv);

    expect(executions).toHaveLength(1);

    expect(executions[0].brokerExecutionId).toBe(
      "exec-order-001"
    );

    expect(executions[0].brokerOrderId).toBe(
      "428719404"
    );
  });

  it("preserves the same OrderID across separate execution fills", async () => {
    const firstCsv = createExecutionCsv(
      "-0.50",
      "exec-fill-001",
      {
        orderId: "428719404",
        price: "1.95",
        quantity: "1",
        netCash: "-195",
      }
    );

    const secondCsv = createExecutionCsv(
      "-0.50",
      "exec-fill-002",
      {
        orderId: "428719404",
        price: "1.96",
        quantity: "1",
        netCash: "-196",
      }
    );

    const firstLines = firstCsv.split("\n");
    const secondLines = secondCsv.split("\n");

    const combinedCsv = [
      firstLines[0],
      firstLines[1],
      secondLines[1],
    ].join("\n");

    const executions = await parseIBKRCsv(combinedCsv);

    expect(executions).toHaveLength(2);

    expect(
      executions.map(
        (execution) => execution.brokerExecutionId
      )
    ).toEqual([
      "exec-fill-001",
      "exec-fill-002",
    ]);

    expect(
      executions.map(
        (execution) => execution.brokerOrderId
      )
    ).toEqual([
      "428719404",
      "428719404",
    ]);
  });

  it("handles exports without an OrderID column", async () => {
    const csv = createExecutionCsv(
      "-1.00",
      "exec-no-order-001"
    );

    const executions = await parseIBKRCsv(csv);

    expect(executions).toHaveLength(1);

    expect(executions[0].brokerExecutionId).toBe(
      "exec-no-order-001"
    );

    expect(executions[0].brokerOrderId).toBeUndefined();
  });

  it("handles an empty OrderID value", async () => {
    const csv = createExecutionCsv(
      "-1.00",
      "exec-empty-order-001",
      {
        orderId: "",
      }
    );

    const executions = await parseIBKRCsv(csv);

    expect(executions).toHaveLength(1);

    expect(executions[0].brokerOrderId).toBeUndefined();
  });
});
