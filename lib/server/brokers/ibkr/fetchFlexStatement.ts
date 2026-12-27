export interface FlexStatementCredentials {
  flex_token: string;
  flex_query_id: string;
}

type FlexRequestStage =
  | "send_request"
  | "get_statement";

interface FlexStatementErrorOptions {
  stage: FlexRequestStage;
  ibkrErrorCode?: string;
  httpStatus?: number;
  retryable?: boolean;
}

export class FlexStatementError extends Error {
  readonly stage: FlexRequestStage;
  readonly ibkrErrorCode?: string;
  readonly httpStatus?: number;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: FlexStatementErrorOptions
  ) {
    super(message);

    this.name = "FlexStatementError";
    this.stage = options.stage;
    this.ibkrErrorCode = options.ibkrErrorCode;
    this.httpStatus = options.httpStatus;
    this.retryable = options.retryable ?? false;
  }
}

// =================================================
// IBKR CONFIGURATION
// =================================================

const IBKR_FLEX_BASE_URL =
  "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService";

const REQUEST_TIMEOUT_MS = 8_000;

const MAX_SEND_REQUEST_ATTEMPTS = 5;

const SEND_REQUEST_RETRY_DELAY_MS = 3_000;

const REPORT_POLL_TIMEOUT_MS = 30_000;

const REPORT_POLL_INTERVAL_MS = 2_000;

const MAX_POLL_ATTEMPTS = 10;

const MAX_SEND_RESPONSE_BYTES = 64 * 1024;

const MAX_STATEMENT_BYTES = 50 * 1024 * 1024;

// =================================================
// HELPERS
// =================================================

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (
      error.name === "TimeoutError" ||
      error.name === "AbortError"
    )
  );
}

// =================================================
// RESPONSE SIZE PROTECTION
// =================================================

async function readResponseText(
  response: Response,
  maxBytes: number,
  stage: FlexRequestStage
): Promise<string> {

  const contentLength =
    Number(
      response.headers.get("content-length")
    );

  if (
    Number.isFinite(contentLength) &&
    contentLength > maxBytes
  ) {
    await response.body?.cancel();

    throw new FlexStatementError(
      "The IBKR response exceeds the supported size limit.",
      { stage }
    );
  }

  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();

  const decoder = new TextDecoder();

  let totalBytes = 0;
  let result = "";

  try {

    while (true) {

      const {
        done,
        value,
      } = await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > maxBytes) {

        await reader.cancel();

        throw new FlexStatementError(
          "The IBKR response exceeds the supported size limit.",
          { stage }
        );

      }

      result += decoder.decode(
        value,
        { stream: true }
      );

    }

    result += decoder.decode();

    return result;

  } finally {

    reader.releaseLock();

  }

}

// =================================================
// HTTP REQUEST
// =================================================

async function fetchFlexResponse(
  url: URL,
  stage: FlexRequestStage,
  maxBytes: number,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<{
  response: Response;
  text: string;
}> {

  let response: Response;

  try {

    response = await fetch(
      url.toString(),
      {
        method: "GET",

        cache: "no-store",

        redirect: "error",

       headers: {
  "User-Agent": `Node.js/${process.versions.node}`,
  Accept:
    "application/xml,text/xml,text/csv,text/plain,*/*",
},

        signal: AbortSignal.timeout(
          timeoutMs
        ),
      }
    );

  } catch (error) {

    throw new FlexStatementError(
      isTimeoutError(error)
        ? "The request to IBKR timed out."
        : "Unable to reach the IBKR Flex Web Service.",
      {
        stage,
        retryable: true,
      }
    );

  }

  let text: string;

  try {

    text = await readResponseText(
      response,
      maxBytes,
      stage
    );

  } catch (error) {

    if (
      error instanceof FlexStatementError
    ) {
      throw error;
    }

    throw new FlexStatementError(
      isTimeoutError(error)
        ? "The IBKR response timed out."
        : "Unable to read the IBKR response.",
      {
        stage,
        retryable: true,
      }
    );

  }

  return {
    response,
    text,
  };

}

// =================================================
// XML RESPONSE PARSING
// =================================================

function extractXmlValue(
  xml: string,
  tag: string
): string | undefined {

  const expression = new RegExp(
    `<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`,
    "i"
  );

  const match = xml.match(expression);

  if (!match?.[1]) {
    return undefined;
  }

  return match[1]
    .replace(
      /^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/,
      "$1"
    )
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();

}

// =================================================
// IBKR ERROR MESSAGES
// =================================================

function getIbkrErrorMessage(
  errorCode?: string
): string {

  switch (errorCode) {

    case "1001":
      return "IBKR could not generate the report. Try again shortly.";

    case "1003":
      return "The requested statement is not available.";

    case "1004":
      return "The statement is incomplete. Try again shortly.";

    case "1005":
      return "IBKR settlement data is not ready.";

    case "1006":
      return "IBKR FIFO P/L data is not ready.";

    case "1007":
      return "IBKR MTM P/L data is not ready.";

    case "1008":
  return "IBKR MTM and FIFO P/L data are not ready.";

    case "1009":
      return "IBKR is experiencing heavy server load.";

    case "1010":
      return "This is a legacy Flex Query. Convert it to an Activity Flex Query.";

    case "1011":
      return "The IBKR service account is inactive.";

    case "1012":
      return "The Flex Web Service token has expired.";

    case "1013":
      return "IBKR rejected the request because of an IP restriction.";

    case "1014":
      return "The Flex Query ID is invalid.";

    case "1015":
      return "The Flex Web Service token is invalid.";

    case "1016":
      return "The IBKR account associated with the request is invalid.";

    case "1017":
      return "The IBKR report reference code is invalid.";

    case "1018":
      return "IBKR request limit reached. Wait before trying again.";

    case "1019":
      return "IBKR is still generating the report.";

    case "1020":
      return "IBKR could not validate the request.";

    case "1021":
      return "IBKR could not retrieve the report at this time.";


    default:
      return "IBKR returned an unexpected Flex Web Service error.";

  }

}

// =================================================
// RETRYABLE REPORT ERRORS
// =================================================

function isRetryableReportError(
  errorCode?: string
): boolean {

  return [
    "1001",
    "1004",
    "1005",
    "1006",
    "1007",
    "1008",
    "1009",
    "1019",
    "1021",
  ].includes(errorCode ?? "");

}

// =================================================
// CREATE IBKR ERROR
// =================================================

function createIbkrError(
  xml: string,
  stage: FlexRequestStage,
  httpStatus?: number
): FlexStatementError {

  // =============================================
  // EXTRACT IBKR ERROR DETAILS
  // =============================================

  const errorCode =
    extractXmlValue(
      xml,
      "ErrorCode"
    );

  const ibkrMessage =
    extractXmlValue(
      xml,
      "ErrorMessage"
    )
      ?.replace(/[\u0000-\u001F\u007F]/g, " ")
      .trim()
      .slice(0, 300);

  // =============================================
  // DETERMINE RETRY BEHAVIOR
  // =============================================

  const retryable =
    stage === "get_statement" &&
    (
      errorCode
        ? isRetryableReportError(errorCode)
        : (
            httpStatus !== undefined &&
            httpStatus >= 500
          )
    );

  // =============================================
  // SELECT ERROR MESSAGE
  // =============================================

  const mappedMessage =
    getIbkrErrorMessage(errorCode);

  const fallbackMessage =
    "IBKR returned an unexpected Flex Web Service error.";

  const message =
    mappedMessage !== fallbackMessage
      ? mappedMessage
      : ibkrMessage || fallbackMessage;

  // =============================================
  // RETURN STRUCTURED ERROR
  // =============================================

  return new FlexStatementError(
    message,
    {
      stage,
      ibkrErrorCode: errorCode,
      httpStatus,
      retryable,
    }
  );

}

// =================================================
// CHECK XML RESPONSE
// =================================================

function isXmlResponse(
  value: string
): boolean {
  return /^\s*</.test(value);
}

// =================================================
// FLEX STATEMENT
// =================================================

export async function fetchFlexStatement(
  credentials: FlexStatementCredentials
): Promise<string> {

  const flexToken =
    credentials.flex_token?.trim();

  const flexQueryId =
    credentials.flex_query_id?.trim();

  // =============================================
  // VALIDATE CREDENTIAL INPUT
  // =============================================

  if (
    !flexToken ||
    flexToken.length > 256 ||
    /[\u0000-\u001F]/.test(flexToken)
  ) {

    throw new FlexStatementError(
      "A valid Flex Web Service token is required.",
      {
        stage: "send_request",
      }
    );

  }

  if (
    !flexQueryId ||
    !/^\d{1,32}$/.test(flexQueryId)
  ) {

    throw new FlexStatementError(
      "A valid numeric Flex Query ID is required.",
      {
        stage: "send_request",
      }
    );

  }

  // =============================================
  // SEND REQUEST WITH RATE-LIMIT RETRY
  // =============================================

  const sendRequestUrl = new URL(
    `${IBKR_FLEX_BASE_URL}/SendRequest`
  );

  sendRequestUrl.searchParams.set(
    "t",
    flexToken
  );

  sendRequestUrl.searchParams.set(
    "q",
    flexQueryId
  );

  sendRequestUrl.searchParams.set(
    "v",
    "3"
  );

  let referenceCode: string | undefined;

  for (
    let attempt = 1;
    attempt <= MAX_SEND_REQUEST_ATTEMPTS;
    attempt++
  ) {

    const sendResult =
      await fetchFlexResponse(
        sendRequestUrl,
        "send_request",
        MAX_SEND_RESPONSE_BYTES
      );

    const sendStatus =
      extractXmlValue(
        sendResult.text,
        "Status"
      );

    const currentReferenceCode =
      extractXmlValue(
        sendResult.text,
        "ReferenceCode"
      );

const isSuccessfulResponse =
  sendResult.response.ok &&
  sendStatus?.toLowerCase() === "success" &&
  !!currentReferenceCode &&
  /^[A-Za-z0-9_-]{1,128}$/.test(
    currentReferenceCode
  );

    if (isSuccessfulResponse) {

      referenceCode = currentReferenceCode;

      break;

    }

    const errorCode =
      extractXmlValue(
        sendResult.text,
        "ErrorCode"
      );

    // =========================================
    // IBKR RATE LIMIT: ERROR 1018
    // =========================================

    if (
      errorCode === "1018" &&
      attempt < MAX_SEND_REQUEST_ATTEMPTS
    ) {

      await sleep(
        SEND_REQUEST_RETRY_DELAY_MS
      );

      continue;

    }

    // =========================================
    // REQUEST FAILED
    // =========================================

    throw createIbkrError(
      sendResult.text,
      "send_request",
      sendResult.response.status
    );

  }

// =============================================
// VALIDATE REFERENCE CODE
// =============================================

if (!referenceCode) {
  throw new FlexStatementError(
    "IBKR did not return a valid Flex report reference code.",
    {
      stage: "send_request",
    }
  );
}

  // =============================================
  // GET STATEMENT
  // =============================================

  const pollDeadline =
    Date.now() + REPORT_POLL_TIMEOUT_MS;

  let lastPollingError:
    FlexStatementError | undefined;

  for (
    let attempt = 1;
    attempt <= MAX_POLL_ATTEMPTS &&
    Date.now() < pollDeadline;
    attempt++
  ) {

    const remainingTime =
      pollDeadline - Date.now();

    const requestTimeout =
      Math.max(
        1,
        Math.min(
          REQUEST_TIMEOUT_MS,
          remainingTime
        )
      );

    const statementUrl = new URL(
      `${IBKR_FLEX_BASE_URL}/GetStatement`
    );

    statementUrl.searchParams.set(
      "q",
      referenceCode
    );

    statementUrl.searchParams.set(
      "t",
      flexToken
    );

    statementUrl.searchParams.set(
      "v",
      "3"
    );

    try {

      const statementResult =
        await fetchFlexResponse(
          statementUrl,
          "get_statement",
          MAX_STATEMENT_BYTES,
          requestTimeout
        );

      const statementText =
  statementResult.text
    .replace(/^\uFEFF/, "")
    .trimStart();

      if (
        !statementResult.response.ok
      ) {

        throw createIbkrError(
          statementText,
          "get_statement",
          statementResult.response.status
        );

      }

      if (!statementText) {

        throw new FlexStatementError(
          "IBKR has not returned the report yet.",
          {
            stage: "get_statement",
            retryable: true,
          }
        );

      }

      // =========================================
      // IBKR ERROR RESPONSE
      // =========================================

      if (
        isXmlResponse(statementText)
      ) {

        const hasIbkrError =
          Boolean(
            extractXmlValue(
              statementText,
              "ErrorCode"
            ) ||
            extractXmlValue(
              statementText,
              "ErrorMessage"
            )
          );

        // =========================================
        // IBKR ERROR RESPONSE
        // =========================================

        if (hasIbkrError) {

          throw createIbkrError(
            statementText,
            "get_statement",
            statementResult.response.status
          );

        }

        // =========================================
        // UNEXPECTED XML RESPONSE
        // =========================================

        throw new FlexStatementError(
          "IBKR returned an XML response instead of the CSV report. Verify the Flex Query output format.",
          {
            stage: "get_statement",
          }
        );

      }

      // =========================================
      // REPORT RETRIEVED
      // =========================================

      return statementText;

    } catch (error) {

      if (
        !(
          error instanceof FlexStatementError
        ) ||
        !error.retryable
      ) {
        throw error;
      }

      lastPollingError = error;

    }

    if (
      attempt < MAX_POLL_ATTEMPTS &&
      Date.now() < pollDeadline
    ) {

      await sleep(
        Math.min(
          REPORT_POLL_INTERVAL_MS,
          pollDeadline - Date.now()
        )
      );

    }

  }

  throw new FlexStatementError(
    lastPollingError?.message ??
      "IBKR report generation timed out.",
    {
      stage: "get_statement",
      ibkrErrorCode:
        lastPollingError?.ibkrErrorCode,
      retryable: true,
    }
  );

}