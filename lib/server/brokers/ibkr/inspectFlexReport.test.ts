import { describe, expect, it } from "vitest";

import {
  inspectFlexReport,
} from "./inspectFlexReport";

// =================================================
// TEST FIXTURES
// =================================================

const REQUIRED_HEADERS = [
  "ClientAccountID",
  "LevelOfDetail",
  "Date/Time",
  "Buy/Sell",
  "Quantity",
  "Symbol",
  "T. Price",
];

const HEADER_ROW =
  REQUIRED_HEADERS.join(",");

function createExecutionRow(
  accountId = "U1234567"
): string {
  return [
    accountId,
    "EXECUTION",
    "2026-12-01 09:30:00",
    "BUY",
    "10",
    "AAPL",
    "100.00",
  ].join(",");
}

// =================================================
// TESTS
// =================================================

describe("inspectFlexReport", () => {

  // =============================================
  // VALID REPORT WITH EXECUTIONS
  // =============================================

  it("validates a report containing executions", () => {

    const csv = [
      HEADER_ROW,
      createExecutionRow(),
    ].join("\n");

    const result = inspectFlexReport(
      csv,
      "U1234567"
    );

    expect(result).toEqual({
      valid: true,
      message:
        "Flex report retrieved and required execution headers validated.",
      accountStatus: "passed",
      accountMessage:
        "Returned account IDs match the configured broker account.",
    });

  });

  // =============================================
  // EMPTY REPORT
  // =============================================

  it("accepts a valid header-only report with zero executions", () => {

    const result = inspectFlexReport(
      HEADER_ROW,
      "U1234567"
    );

    expect(result).toEqual({
      valid: true,
      message:
        "Flex report retrieved and its execution headers validated.",
      accountStatus: "not_verified",
      accountMessage:
        "No account IDs were present in the returned rows. The report may contain no activity.",
    });

  });

  // =============================================
  // CASE-INSENSITIVE ACCOUNT MATCHING
  // =============================================

  it("matches account IDs without case sensitivity", () => {

    const csv = [
      HEADER_ROW,
      createExecutionRow("u1234567"),
    ].join("\n");

    const result = inspectFlexReport(
      csv,
      "U1234567"
    );

    expect(result.valid).toBe(true);
    expect(result.accountStatus).toBe("passed");

  });

  // =============================================
  // ACCOUNT MISMATCH
  // =============================================

  it("rejects a report containing a different account ID", () => {

    const csv = [
      HEADER_ROW,
      createExecutionRow("U9999999"),
    ].join("\n");

    const result = inspectFlexReport(
      csv,
      "U1234567"
    );

    expect(result).toEqual({
      valid: true,
      message:
        "Flex report retrieved, but the returned account does not match the configured account.",
      accountStatus: "failed",
      accountMessage:
        "The report contains an account ID different from the configured broker account.",
    });

  });

  // =============================================
  // MISSING REQUIRED HEADERS
  // =============================================

  it("rejects a report with missing required headers", () => {

    const incompleteHeaders =
      REQUIRED_HEADERS.filter(
        (field) => field !== "LevelOfDetail"
      );

    const csv =
      incompleteHeaders.join(",");

    const result = inspectFlexReport(
      csv,
      "U1234567"
    );

    expect(result.valid).toBe(false);

    expect(result.message).toBe(
      "Flex report is missing required fields: LevelOfDetail."
    );

    expect(result.accountStatus).toBe(
      "not_verified"
    );

  });

  // =============================================
  // MISSING SYMBOL OR PRICE
  // =============================================

  it("rejects a report missing symbol or execution price fields", () => {

    const incompleteHeaders =
      REQUIRED_HEADERS.filter(
        (field) => field !== "Symbol"
      );

    const csv =
      incompleteHeaders.join(",");

    const result = inspectFlexReport(
      csv,
      "U1234567"
    );

    expect(result.valid).toBe(false);

    expect(result.message).toBe(
      "Flex Query is missing required symbol or execution price fields."
    );

    expect(result.accountStatus).toBe(
      "not_verified"
    );

  });

  // =============================================
  // MALFORMED CSV
  // =============================================

  it("rejects a report containing CSV parsing errors", () => {

    const malformedExecution =
      'U1234567,EXECUTION,"2026-12-01 09:30:00,BUY,10,AAPL,100.00';

    const csv = [
      HEADER_ROW,
      malformedExecution,
    ].join("\n");

    const result = inspectFlexReport(
      csv,
      "U1234567"
    );

    expect(result.valid).toBe(false);

    expect(result.message).toBe(
      "IBKR returned a CSV report with parsing errors."
    );

    expect(result.accountStatus).toBe(
      "not_verified"
    );

  });

});