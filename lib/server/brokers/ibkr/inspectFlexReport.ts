import Papa from "papaparse";

// =================================================
// TYPES
// =================================================

export type AccountVerificationStatus =
  | "passed"
  | "failed"
  | "not_verified";

export interface FlexReportInspection {
  valid: boolean;
  message: string;
  accountStatus: AccountVerificationStatus;
  accountMessage: string;
}

// =================================================
// FLEX REPORT VALIDATION
// =================================================

export function inspectFlexReport(
  csv: string,
  expectedAccountId: string
): FlexReportInspection {

  const normalizedCsv =
    csv.replace(/^\uFEFF/, "");

  const normalizedExpectedAccountId =
    expectedAccountId.trim().toUpperCase();

  // =============================================
  // EXTRACT CSV HEADERS INDEPENDENTLY
  // =============================================

  const headerResult =
    Papa.parse<string[]>(
      normalizedCsv,
      {
        header: false,
        preview: 1,
        skipEmptyLines: true,
      }
    );

  const headers =
    headerResult.data[0] ?? [];

  // =============================================
  // STREAM EXECUTION ROWS
  // =============================================

  let hasAccountId = false;
  let hasMismatchedAccount = false;

  let hasParsingErrors =
    headerResult.errors.length > 0;

  Papa.parse<Record<string, string>>(
    normalizedCsv,
    {
      header: true,
      skipEmptyLines: true,

      step: (result) => {

        if (result.errors.length > 0) {
          hasParsingErrors = true;
        }

        const accountId =
          String(
            result.data.ClientAccountID ?? ""
          ).trim();

        if (accountId) {

          hasAccountId = true;

          if (
            accountId.toUpperCase() !==
            normalizedExpectedAccountId
          ) {
            hasMismatchedAccount = true;
          }

        }

      },
    }
  );

  // =============================================
  // VALIDATE CSV HEADERS
  // =============================================

  const availableFields = new Set(
    headers.map(
      (field) =>
        field.replace(/^\uFEFF/, "").trim()
    )
  );

  const requiredFields = [
    "ClientAccountID",
    "LevelOfDetail",
    "Date/Time",
    "Buy/Sell",
    "Quantity",
  ];

  const missingFields =
    requiredFields.filter(
      (field) => !availableFields.has(field)
    );

  const hasSymbolField =
    availableFields.has("Symbol") ||
    availableFields.has("UnderlyingSymbol");

  const hasPriceField = [
    "T. Price",
    "Trade Price",
    "TradePrice",
    "Price",
  ].some(
    (field) => availableFields.has(field)
  );

  if (missingFields.length > 0) {

    return {
      valid: false,
      message:
        `Flex report is missing required fields: ${missingFields.join(", ")}.`,
      accountStatus: "not_verified",
      accountMessage:
        "Account identity could not be verified.",
    };

  }

  if (!hasSymbolField || !hasPriceField) {

    return {
      valid: false,
      message:
        "Flex Query is missing required symbol or execution price fields.",
      accountStatus: "not_verified",
      accountMessage:
        "Account identity could not be verified.",
    };

  }

  if (hasParsingErrors) {

    return {
      valid: false,
      message:
        "IBKR returned a CSV report with parsing errors.",
      accountStatus: "not_verified",
      accountMessage:
        "Account identity could not be verified.",
    };

  }

  // =============================================
  // VERIFY ACCOUNT IDENTITY
  // =============================================

  if (!hasAccountId) {

    return {
      valid: true,
      message:
        "Flex report retrieved and its execution headers validated.",
      accountStatus: "not_verified",
      accountMessage:
        "No account IDs were present in the returned rows. The report may contain no activity.",
    };

  }

  if (hasMismatchedAccount) {

    return {
      valid: true,
      message:
        "Flex report retrieved, but the returned account does not match the configured account.",
      accountStatus: "failed",
      accountMessage:
        "The report contains an account ID different from the configured broker account.",
    };

  }

  return {
    valid: true,
    message:
      "Flex report retrieved and required execution headers validated.",
    accountStatus: "passed",
    accountMessage:
      "Returned account IDs match the configured broker account.",
  };

}