import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  fetchFlexStatement,
  FlexStatementError,
} from "@/lib/server/brokers/ibkr/fetchFlexStatement";

// =================================================
// TEST CREDENTIALS
// =================================================

const credentials = {
  flex_token: "test-flex-token",
  flex_query_id: "12345",
};

const csvReport = [
  "ClientAccountID,LevelOfDetail,Date/Time,Symbol,Quantity,Buy/Sell",
  "U123,EXECUTION,20261227 09:30:00,QQQ,2,BUY",
].join("\n");

// =================================================
// RESPONSE BUILDERS
// =================================================

function createXmlResponse(
  body: string,
  status = 200
): Response {
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
    <FlexStatementResponse>${body}</FlexStatementResponse>`,
    {
      status,
      headers: {
        "content-type": "application/xml",
      },
    }
  );
}

function createSendSuccess(
  referenceCode = "123456789"
): Response {
  return createXmlResponse(`
    <Status>Success</Status>
    <ReferenceCode>${referenceCode}</ReferenceCode>
  `);
}

function createIbkrError(
  errorCode: string,
  message = "IBKR test error"
): Response {
  return createXmlResponse(`
    <Status>Fail</Status>
    <ErrorCode>${errorCode}</ErrorCode>
    <ErrorMessage>${message}</ErrorMessage>
  `);
}

function createCsvResponse(): Response {
  return new Response(
    csvReport,
    {
      status: 200,
      headers: {
        "content-type": "text/csv",
      },
    }
  );
}

// =================================================
// FETCH MOCK
// =================================================

function mockFetchResponses(
  ...responses: Response[]
) {
  const fetchMock = vi.fn<typeof fetch>();

  responses.forEach((response) => {
    fetchMock.mockResolvedValueOnce(response);
  });

  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
}

// =================================================
// CLEANUP
// =================================================

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// =================================================
// SUCCESSFUL REQUEST
// =================================================

describe("fetchFlexStatement — successful retrieval", () => {

  it("retrieves a Flex report using the IBKR V3 endpoints", async () => {

    const fetchMock = mockFetchResponses(
      createSendSuccess(),
      createCsvResponse()
    );

    const result =
      await fetchFlexStatement(credentials);

    expect(result).toBe(csvReport);

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstRequest =
      fetchMock.mock.calls[0];

    const sendRequestUrl =
      new URL(String(firstRequest[0]));

    expect(sendRequestUrl.pathname).toContain(
      "/AccountManagement/FlexWebService/SendRequest"
    );

    expect(sendRequestUrl.searchParams.get("t")).toBe(
      credentials.flex_token
    );

    expect(sendRequestUrl.searchParams.get("q")).toBe(
      credentials.flex_query_id
    );

    expect(sendRequestUrl.searchParams.get("v")).toBe("3");

    const secondRequest =
      fetchMock.mock.calls[1];

    const statementUrl =
      new URL(String(secondRequest[0]));

    expect(statementUrl.pathname).toContain(
      "/AccountManagement/FlexWebService/GetStatement"
    );

    expect(statementUrl.searchParams.get("q")).toBe(
      "123456789"
    );

    expect(statementUrl.searchParams.get("v")).toBe("3");

  });

  it("sends a runtime-specific User-Agent header", async () => {

    const fetchMock = mockFetchResponses(
      createSendSuccess(),
      createCsvResponse()
    );

    await fetchFlexStatement(credentials);

    const requestOptions =
      fetchMock.mock.calls[0][1];

    const headers =
      requestOptions?.headers as Record<string, string>;

    expect(headers["User-Agent"]).toBe(
      `Node.js/${process.versions.node}`
    );

  });

});

// =================================================
// SEND REQUEST HTTP VALIDATION
// =================================================

describe("fetchFlexStatement — SendRequest HTTP validation", () => {

  it("rejects unsuccessful HTTP responses even when the XML body indicates success", async () => {

    const fetchMock = mockFetchResponses(
      createXmlResponse(
        `
          <Status>Success</Status>
          <ReferenceCode>123456789</ReferenceCode>
        `,
        503
      )
    );

    await expect(
      fetchFlexStatement(credentials)
    ).rejects.toMatchObject({
      name: "FlexStatementError",
      stage: "send_request",
      httpStatus: 503,
      retryable: false,
      message:
        "IBKR returned an unexpected Flex Web Service error.",
    });

    // GetStatement must never be called.
    expect(fetchMock).toHaveBeenCalledTimes(1);

  });

});

// =================================================
// RATE LIMIT RETRY
// =================================================

describe("fetchFlexStatement — rate-limit handling", () => {

  it("retries error 1018 after the configured delay", async () => {

    vi.useFakeTimers();

    const fetchMock = mockFetchResponses(
      createIbkrError("1018"),
      createSendSuccess(),
      createCsvResponse()
    );

    const requestPromise =
      fetchFlexStatement(credentials);

    await vi.runAllTimersAsync();

    const result = await requestPromise;

    expect(result).toBe(csvReport);

    expect(fetchMock).toHaveBeenCalledTimes(3);

  });

  it("stops after five consecutive rate-limit failures", async () => {

    vi.useFakeTimers();

    const fetchMock = mockFetchResponses(
      createIbkrError("1018"),
      createIbkrError("1018"),
      createIbkrError("1018"),
      createIbkrError("1018"),
      createIbkrError("1018")
    );

    const requestPromise =
      fetchFlexStatement(credentials);

    const assertion = expect(
      requestPromise
    ).rejects.toMatchObject({
      name: "FlexStatementError",
      stage: "send_request",
      ibkrErrorCode: "1018",
      retryable: false,
    });

    await vi.runAllTimersAsync();

    await assertion;

    expect(fetchMock).toHaveBeenCalledTimes(5);

  });

});

// =================================================
// CREDENTIAL VALIDATION
// =================================================

describe("fetchFlexStatement — credential validation", () => {

  it("rejects an empty Flex token without making a request", async () => {

    const fetchMock = mockFetchResponses();

    await expect(
      fetchFlexStatement({
        flex_token: "",
        flex_query_id: "12345",
      })
    ).rejects.toThrow(
      "A valid Flex Web Service token is required."
    );

    expect(fetchMock).not.toHaveBeenCalled();

  });

  it("rejects an invalid Flex Query ID without making a request", async () => {

    const fetchMock = mockFetchResponses();

    await expect(
      fetchFlexStatement({
        flex_token: "test-flex-token",
        flex_query_id: "INVALID",
      })
    ).rejects.toThrow(
      "A valid numeric Flex Query ID is required."
    );

    expect(fetchMock).not.toHaveBeenCalled();

  });

  it("does not retry an invalid Flex Query error", async () => {

    const fetchMock = mockFetchResponses(
      createIbkrError(
        "1014",
        "Invalid query"
      )
    );

    await expect(
      fetchFlexStatement(credentials)
    ).rejects.toMatchObject({
      name: "FlexStatementError",
      stage: "send_request",
      ibkrErrorCode: "1014",
      retryable: false,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

  });

});

// =================================================
// REPORT POLLING
// =================================================

describe("fetchFlexStatement — report polling", () => {

  it("continues polling while the report is being generated", async () => {

    vi.useFakeTimers();

    const fetchMock = mockFetchResponses(
      createSendSuccess(),
      createIbkrError("1019"),
      createCsvResponse()
    );

    const requestPromise =
      fetchFlexStatement(credentials);

    await vi.runAllTimersAsync();

    const result = await requestPromise;

    expect(result).toBe(csvReport);

    expect(fetchMock).toHaveBeenCalledTimes(3);

  });

  it("does not retry a non-retryable report error", async () => {

    const fetchMock = mockFetchResponses(
      createSendSuccess(),
      createIbkrError("1012")
    );

    await expect(
      fetchFlexStatement(credentials)
    ).rejects.toMatchObject({
      name: "FlexStatementError",
      stage: "get_statement",
      ibkrErrorCode: "1012",
      retryable: false,
      message: "The Flex Web Service token has expired.",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

  });

  it("retries temporary HTTP 503 errors during report polling", async () => {

    vi.useFakeTimers();

    const fetchMock = mockFetchResponses(
      createSendSuccess(),

      new Response(
        "Temporary service unavailable",
        {
          status: 503,
        }
      ),

      createCsvResponse()
    );

    const requestPromise =
      fetchFlexStatement(credentials);

    await vi.runAllTimersAsync();

    const result = await requestPromise;

    expect(result).toBe(csvReport);

    expect(fetchMock).toHaveBeenCalledTimes(3);

  });

it("stops after the maximum report polling attempts", async () => {

  vi.useFakeTimers();

  const fetchMock = mockFetchResponses(
    createSendSuccess(),

    ...Array.from(
      { length: 10 },
      () => createIbkrError("1019")
    )
  );

  const requestPromise =
    fetchFlexStatement(credentials);

  const assertion = expect(
    requestPromise
  ).rejects.toMatchObject({
    name: "FlexStatementError",
    stage: "get_statement",
    ibkrErrorCode: "1019",
    retryable: true,
    message: "IBKR is still generating the report.",
  });

  await vi.runAllTimersAsync();

  await assertion;

  // One SendRequest + ten GetStatement attempts.
  expect(fetchMock).toHaveBeenCalledTimes(11);

});

it("removes a UTF-8 BOM from the retrieved CSV report", async () => {

  const fetchMock = mockFetchResponses(
    createSendSuccess(),

    new Response(
      `\uFEFF${csvReport}`,
      {
        status: 200,
        headers: {
          "content-type": "text/csv",
        },
      }
    )
  );

  const result =
    await fetchFlexStatement(credentials);

  expect(result).toBe(csvReport);

  expect(fetchMock).toHaveBeenCalledTimes(2);

});

it("rejects unexpected XML responses instead of treating them as CSV", async () => {

  const fetchMock = mockFetchResponses(
    createSendSuccess(),

    createXmlResponse(
      "<Status>Success</Status>"
    )
  );

  await expect(
    fetchFlexStatement(credentials)
  ).rejects.toMatchObject({
    name: "FlexStatementError",
    stage: "get_statement",
    message:
      "IBKR returned an XML response instead of the CSV report. Verify the Flex Query output format.",
  });

  expect(fetchMock).toHaveBeenCalledTimes(2);

});

it("rejects streamed oversized responses without Content-Length", async () => {

  const oversizedBody =
    "x".repeat(64 * 1024 + 1);

  const oversizedResponse = new Response(
    oversizedBody,
    {
      status: 200,
    }
  );

  expect(
    oversizedResponse.headers.get("content-length")
  ).toBeNull();

  const fetchMock =
    mockFetchResponses(oversizedResponse);

  await expect(
    fetchFlexStatement(credentials)
  ).rejects.toMatchObject({
    name: "FlexStatementError",
    stage: "send_request",
    message:
      "The IBKR response exceeds the supported size limit.",
  });

  expect(fetchMock).toHaveBeenCalledTimes(1);

});

it("does not expose raw IBKR ErrorMessage from GetStatement XML errors", async () => {

  const fetchMock = mockFetchResponses(
    createSendSuccess(),

    createIbkrError(
      "1999",
      "Statement generation failed due to query configuration."
    )
  );

  await expect(
    fetchFlexStatement(credentials)
  ).rejects.toMatchObject({
    name: "FlexStatementError",
    stage: "get_statement",
    ibkrErrorCode: "1999",
    retryable: false,
    message:
  "IBKR returned an unexpected Flex Web Service error.",
  });

  expect(fetchMock).toHaveBeenCalledTimes(2);

});

});

// =================================================
// NETWORK AND RESPONSE HANDLING
// =================================================

describe("fetchFlexStatement — network protection", () => {

  it("converts network timeouts into structured errors", async () => {

    const timeoutError = new Error("Request timeout");

    timeoutError.name = "TimeoutError";

    const fetchMock =
      vi.fn<typeof fetch>()
        .mockRejectedValueOnce(timeoutError);

    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchFlexStatement(credentials)
    ).rejects.toMatchObject({
      name: "FlexStatementError",
      stage: "send_request",
      retryable: true,
      message: "The request to IBKR timed out.",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

  });

  it("rejects an oversized SendRequest response", async () => {

    const oversizedBody =
      "x".repeat(64 * 1024 + 1);

    const oversizedResponse = new Response(
      oversizedBody,
      {
        status: 200,
        headers: {
          "content-length": String(
            oversizedBody.length
          ),
        },
      }
    );

    const fetchMock =
      mockFetchResponses(oversizedResponse);

    await expect(
      fetchFlexStatement(credentials)
    ).rejects.toBeInstanceOf(
      FlexStatementError
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);

  });

});

// =================================================
// IBKR ERROR MESSAGE HANDLING
// =================================================

describe("fetchFlexStatement — IBKR error messages", () => {

  it("does not expose raw IBKR ErrorMessage for unknown error codes", async () => {

    const fetchMock = mockFetchResponses(
      createIbkrError(
        "1999",
        "Query configuration has unsupported fields."
      )
    );

    await expect(
      fetchFlexStatement(credentials)
    ).rejects.toMatchObject({
      name: "FlexStatementError",
      stage: "send_request",
      ibkrErrorCode: "1999",
      message:
  "IBKR returned an unexpected Flex Web Service error.",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

  });

});