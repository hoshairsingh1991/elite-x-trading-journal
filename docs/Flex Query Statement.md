# ELITE X — IBKR FLEX STATEMENT TRANSPORT
# MASTER ENGINEERING NOTES

Last Updated: December 27, 2026
Status: Implemented and validated
Scope: Shared IBKR Flex Web Service transport layer only

============================================================
1. PURPOSE OF THIS FILE
============================================================

Primary File:
lib/server/brokers/ibkr/fetchFlexStatement.ts

Dedicated Test File:
lib/server/brokers/ibkr/fetchFlexStatement.test.ts

This module is responsible for communicating with Interactive
Brokers (IBKR) through the Flex Web Service API.

Its responsibility is strictly limited to:

- Validating Flex credentials before making requests.
- Sending Flex report requests to IBKR.
- Retrieving the generated report.
- Handling IBKR responses and errors.
- Managing rate limits and temporary failures.
- Polling while IBKR generates a report.
- Applying network timeouts and response-size limits.
- Returning the retrieved CSV report to its caller.

It is a shared infrastructure component.

Both normal IBKR synchronization and other features that need
to retrieve a Flex report must use this transport layer rather
than implementing their own IBKR HTTP communication.

IMPORTANT:

This module retrieves reports. It does not own the trade
reconstruction or execution-import process.

It must not:

- Parse executions into Elite X trades.
- Pair executions.
- Reconstruct logical trades.
- Calculate commissions.
- Write executions to Supabase.
- Write trades to Supabase.
- Modify the canonical execution ledger.
- Change broker synchronization status.
- Update last_sync_at.

The return value is the retrieved CSV string.

Downstream consumers are responsible for their own processing.

============================================================
2. WHY WE REPLACED THE PREVIOUS IMPLEMENTATION
============================================================

We replaced the previous implementation with a more structured
transport implementation because the IBKR connection layer
needed predictable error handling, controlled retries,
stronger response protection, and reusable behavior.

The new implementation establishes a clear separation between
communication with IBKR and the application's trading-data
processing architecture.

The main engineering objectives were:

A. STRUCTURED ERROR HANDLING

Introduced FlexStatementError.

Instead of relying on generic errors, callers can identify:

- Which stage failed.
- The IBKR error code, when available.
- The HTTP status, when available.
- Whether the failure is retryable.
- A user-readable error message.

B. CONTROLLED RETRY BEHAVIOR

Different failures require different treatment.

For example:

- Rate limiting should be retried.
- A report that is still generating should be polled again.
- An invalid token should not be retried repeatedly.
- An invalid Flex Query ID should not be retried repeatedly.

The new implementation distinguishes these conditions.

C. CONTROLLED REPORT POLLING

IBKR may accept a report request before the report is ready.

The transport layer now handles report-generation polling within
a defined time window and maximum attempt count.

D. NETWORK AND RESPONSE PROTECTION

Added:

- Request timeouts.
- Response-size limits.
- Streaming response reads.
- HTTP response validation.
- Redirect rejection.
- Cache prevention.
- Structured network errors.

E. SHARED IMPLEMENTATION

Normal broker synchronization and Test Connection must not
maintain separate implementations of the IBKR Flex API.

A single shared transport implementation avoids duplicated
HTTP logic and inconsistent error-handling behavior.

IMPORTANT HISTORICAL NOTE:

The previous complete source file was not included in this
checkpoint review. Therefore, these notes describe the
engineering objectives and capabilities of the replacement,
not a verified line-by-line comparison with every behavior
of the previous implementation.

============================================================
3. CURRENT ARCHITECTURE
============================================================

The transport follows two main IBKR API stages.

STAGE 1 — SendRequest

Endpoint:

https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/SendRequest

The transport sends:

- Flex Web Service token.
- Flex Query ID.
- API version 3.

IBKR should return an XML response containing:

- Status.
- ReferenceCode.

The transport validates:

- HTTP response is successful.
- Status indicates success.
- ReferenceCode exists.
- ReferenceCode follows the accepted character and length rules.

The reference code is required for the next request.

If the request is rate-limited with IBKR error 1018, the
transport applies its controlled retry policy.

STAGE 2 — GetStatement

Endpoint:

https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement

The transport uses:

- ReferenceCode from SendRequest.
- Flex Web Service token.
- API version 3.

IBKR generates and returns the report.

If the report is still being generated, the transport polls
again when the returned error is classified as retryable.

Once the CSV report is successfully retrieved, the transport
returns the CSV string.

The transport does not continue into trade parsing or
persistence.

============================================================
4. CURRENT CONFIGURATION AND LIMITS
============================================================

The following constants are currently implemented.

REQUEST_TIMEOUT_MS = 8,000

Each HTTP request has an 8-second default timeout.

MAX_SEND_REQUEST_ATTEMPTS = 5

Maximum number of SendRequest attempts.

SEND_REQUEST_RETRY_DELAY_MS = 3,000

Delay between SendRequest retries caused by error 1018.

REPORT_POLL_TIMEOUT_MS = 30,000

Maximum report-generation polling window.

REPORT_POLL_INTERVAL_MS = 2,000

Normal delay between report polling attempts.

MAX_POLL_ATTEMPTS = 10

Maximum number of GetStatement attempts.

MAX_SEND_RESPONSE_BYTES = 64 * 1024

Maximum SendRequest response size: 64 KB.

MAX_STATEMENT_BYTES = 50 * 1024 * 1024

Maximum retrieved statement size: 50 MB.

These limits are intentional safeguards.

Do not increase them without considering:

- IBKR response behavior.
- Vercel/server execution constraints.
- Memory consumption.
- Network latency.
- Large trading accounts.
- Report-generation duration.

The polling process is bounded by both the attempt limit and
the polling deadline.

============================================================
5. NETWORK PROTECTION
============================================================

The helper uses the Fetch API.

Current network protections include:

1. Request timeout using AbortSignal.timeout().
2. cache: "no-store".
3. redirect: "error".
4. Runtime-specific Node.js User-Agent.
5. Explicit accepted response content types.
6. HTTP response validation.
7. Streaming response reads.
8. Response-size validation.
9. Structured handling of network failures.

RESPONSE SIZE VALIDATION

The helper checks Content-Length when available.

However, Content-Length cannot be trusted as the only size
protection mechanism.

The response body is also read through a stream.

The helper tracks the actual number of bytes received and
rejects oversized responses even when Content-Length is absent.

This protects the server from unexpectedly large IBKR
responses.

XML AND CSV VALIDATION

SendRequest is expected to return XML.

GetStatement is expected to return CSV.

The helper distinguishes unexpected XML responses from
successful CSV responses.

A response containing unexpected XML must not be returned
as if it were a valid CSV report.

UTF-8 BOM handling:

The helper removes a UTF-8 BOM from the retrieved statement
before returning the CSV string.

============================================================
6. CREDENTIAL VALIDATION
============================================================

Before making a network request, the helper validates the
provided credentials.

Flex token:

- Must not be empty.
- Must not exceed 256 characters.
- Must not contain control characters.
- Is trimmed before use.

Flex Query ID:

- Must not be empty.
- Must contain only numeric characters.
- Must contain between 1 and 32 digits.
- Is trimmed before use.

Invalid credentials produce a FlexStatementError.

No request should be made to IBKR when local credential
validation fails.

This avoids unnecessary API calls and makes input failures
deterministic.

============================================================
7. STRUCTURED ERROR MODEL
============================================================

The implementation introduces:

FlexStatementError

Properties:

- stage
- ibkrErrorCode
- httpStatus
- retryable

Supported stages:

- send_request
- get_statement

This distinction is important.

A failure during SendRequest is different from a failure
during report retrieval.

Callers can use the stage and error code to understand
where the connection process failed.

Examples:

Invalid Flex token:
stage = send_request
ibkrErrorCode = 1015
retryable = false

Invalid Flex Query ID:
stage = send_request
ibkrErrorCode = 1014
retryable = false

Report still generating:
stage = get_statement
ibkrErrorCode = 1019
retryable = true

Temporary report retrieval HTTP failure:
stage = get_statement
httpStatus = 503
retryable = true

Network timeout:
stage reflects the request stage.
retryable = true

Do not replace this structured error architecture with generic
Error objects without considering all downstream consumers.

============================================================
8. IBKR ERROR CODE HANDLING
============================================================

The current helper contains the following local message mappings.

1001 — Report generation unavailable.
1003 — Requested statement unavailable.
1004 — Statement incomplete.
1005 — Settlement data not ready.
1006 — FIFO P/L data not ready.
1007 — MTM P/L data not ready.
1008 — MTM and FIFO P/L data not ready.
1009 — IBKR server load.
1010 — Legacy Flex Query.
1011 — IBKR service account inactive.
1012 — Flex token expired.
1013 — IP restriction.
1014 — Invalid Flex Query ID.
1015 — Invalid Flex token.
1016 — Invalid associated IBKR account.
1017 — Invalid report reference code.
1018 — Request limit reached.
1019 — Report still generating.
1020 — Request validation failure.
1021 — Report retrieval failure.

IMPORTANT:

These are the current application mappings.

Do not assume that every error code is retryable.

The actual retry behavior is determined separately.

UNKNOWN ERROR CODES

When IBKR returns an error code that is not mapped, the
helper attempts to preserve IBKR's ErrorMessage.

The returned message is sanitized:

- Control characters are removed.
- The message is trimmed.
- The message is limited to 300 characters.

This is preferable to discarding useful IBKR diagnostic
information and returning only a generic error.

Error code 1025 is intentionally not assigned a custom
meaning in the current implementation.

Do not add an assumed interpretation without verification.

============================================================
9. RETRY POLICY
============================================================

SENDREQUEST RETRIES

Only IBKR error 1018 is explicitly retried during SendRequest.

Maximum attempts: 5.

Delay: 3 seconds.

After the maximum number of attempts, the helper throws a
non-retryable FlexStatementError.

Invalid credentials and other permanent request failures
must not be repeatedly retried.

GETSTATEMENT POLLING

The helper supports polling while IBKR generates the report.

The following IBKR errors are currently classified as
retryable report errors:

1001
1004
1005
1006
1007
1008
1009
1019
1021

Temporary HTTP 5xx responses without an IBKR error code are
also considered retryable during report retrieval.

Non-retryable errors immediately stop polling.

The polling process stops when either:

- The maximum of 10 attempts is reached.
- The 30-second polling deadline is reached.
- A non-retryable error occurs.
- The report is successfully retrieved.

The helper returns the last relevant polling error when
the polling process ultimately fails.

IMPORTANT ENGINEERING RULE:

Never blindly retry all IBKR errors.

Retrying permanent failures can create unnecessary requests,
increase latency, and make connection diagnostics less clear.

============================================================
10. SECURITY CONSIDERATIONS
============================================================

The Flex token is sensitive broker credential data.

Maintain the following rules:

- Never log the Flex token.
- Never log complete request URLs containing credentials.
- Never log raw Flex reports.
- Never include credentials in user-facing errors.
- Never expose broker credentials in client-side code.
- Never store credentials in test output.
- Do not weaken request validation.
- Do not remove response-size protections.

The current helper does not intentionally log credentials
or raw report content.

The IBKR API expects credentials as request parameters.
Take care when adding diagnostics, tracing, or HTTP logging
around this transport because request URLs contain sensitive
parameters.

============================================================
11. DEDICATED UNIT TEST FILE
============================================================

Test File:

lib/server/brokers/ibkr/fetchFlexStatement.test.ts

Test Framework:

Vitest 4.1.11

The test suite uses mocked Fetch responses.

It does not require a live IBKR connection.

The tests verify the transport behavior deterministically.

CURRENT TEST COUNT:

19 tests passing.

TEST COVERAGE:

A. SUCCESSFUL REQUEST

1. Retrieves a Flex report using the IBKR V3 endpoints.

Verifies:

- SendRequest endpoint.
- GetStatement endpoint.
- Flex token parameter.
- Flex Query ID parameter.
- API version.
- Report reference code.
- Returned CSV content.

2. Sends a runtime-specific User-Agent header.

Verifies that the request includes the Node.js runtime
User-Agent.

B. SENDREQUEST HTTP VALIDATION

3. Rejects unsuccessful HTTP responses even when the XML
body indicates success.

Verifies that an HTTP failure is not mistaken for a
successful IBKR request.

C. RATE LIMIT RETRY

4. Retries error 1018 after the configured delay.

Verifies that a rate-limited request can eventually succeed.

5. Stops after five consecutive rate-limit failures.

Verifies the maximum SendRequest attempt limit.

D. CREDENTIAL VALIDATION

6. Rejects an empty Flex token without making a request.

7. Rejects an invalid Flex Query ID without making a request.

8. Does not retry an invalid Flex Query error.

Verifies permanent Query ID failure behavior.

E. REPORT POLLING

9. Continues polling while the report is being generated.

Verifies handling of error 1019.

10. Does not retry a non-retryable report error.

Verifies expired-token behavior during report retrieval.

11. Retries temporary HTTP 503 errors during report polling.

12. Stops after the maximum report polling attempts.

Verifies:

- One SendRequest.
- Ten GetStatement attempts.
- Correct terminal error.
- No unlimited polling.

F. REPORT FORMAT HANDLING

13. Removes a UTF-8 BOM from the retrieved CSV report.

14. Rejects unexpected XML responses instead of treating
them as CSV.

15. Rejects streamed oversized responses without
Content-Length.

Verifies that actual streamed size is enforced.

16. Preserves IBKR ErrorMessage from GetStatement XML errors.

G. NETWORK AND RESPONSE HANDLING

17. Converts network timeouts into structured errors.

18. Rejects an oversized SendRequest response.

H. IBKR ERROR MESSAGE HANDLING

19. Preserves IBKR ErrorMessage for unknown error codes.

Verifies that useful messages are not discarded when
IBKR returns an unmapped error code.

============================================================
12. HOW TO RUN THE TRANSPORT TESTS
============================================================

Run only this helper's dedicated test suite:

npx vitest run lib/server/brokers/ibkr/fetchFlexStatement.test.ts

Expected result:

Test Files: 1 passed
Tests: 19 passed

Run all project tests:

npx vitest run

Run TypeScript validation:

npx tsc --noEmit

Run the production build:

npm run build

Check whitespace and patch formatting:

git diff --check

============================================================
13. VALIDATION PERFORMED — DECEMBER 27, 2026
============================================================

The following project validation was completed after
implementing the IBKR transport changes and related
connection-test functionality.

TypeScript:

npx tsc --noEmit

Result: PASSED

Vitest:

npx vitest run

Result:

Test Files: 13 passed
Tests: 108 passed

The transport helper's dedicated tests accounted for
19 passing tests.

Production Build:

npm run build

Result: PASSED

Build environment:

Next.js 16.2.6
Turbopack

Static page generation:

33 / 33 pages generated successfully.

Git Patch Validation:

git diff --check

Result: PASSED

These results establish that the implementation passed
the full project validation at that checkpoint.

They do not replace running the tests again after future
changes to the transport layer.

============================================================
14. IMPORTANT ARCHITECTURAL BOUNDARIES
============================================================

The transport helper is infrastructure shared by the
broker synchronization system.

Future development must preserve these boundaries.

RULE 1 — KEEP HTTP COMMUNICATION CENTRALIZED

Do not create a second independent IBKR Flex HTTP client
inside another feature.

Normal broker synchronization and connection diagnostics
should reuse this helper.

RULE 2 — DO NOT MIX TRANSPORT AND TRADE PARSING

fetchFlexStatement.ts should retrieve the report only.

Do not introduce:

- Papa Parse.
- Execution parsing.
- Trade pairing.
- Commission calculations.
- Logical trade reconstruction.
- Analytics calculations.

Those responsibilities belong to downstream modules.

RULE 3 — DO NOT INTRODUCE DATABASE PERSISTENCE

This helper must remain independent of Supabase persistence.

It must not write executions, trades, broker records,
or synchronization metadata.

RULE 4 — PRESERVE DETERMINISTIC ERROR HANDLING

Do not collapse FlexStatementError into generic errors.

Downstream consumers rely on structured error information.

RULE 5 — PRESERVE CONTROLLED RETRIES

Do not retry permanent credential or Query ID failures.

Do not remove the polling attempt limit or deadline.

RULE 6 — PRESERVE RESPONSE SIZE PROTECTION

Do not rely exclusively on Content-Length.

The streamed byte limit is an important protection.

RULE 7 — PROTECT SHARED SYNC BEHAVIOR

Changes to this helper can affect normal IBKR synchronization.

Any modification must be tested against both:

- fetchFlexStatement.test.ts
- The full project test suite.

A successful connection test alone does not prove that
normal broker synchronization remains correct.

============================================================
15. TROUBLESHOOTING GUIDE
============================================================

ISSUE: Flex token rejected.

Investigate:

- Token validity.
- Token expiration.
- IBKR Flex Web Service activation.
- Error code 1012 or 1015.
- Whether the correct token was supplied.

Do not introduce retries for invalid credentials.

ISSUE: Flex Query ID rejected.

Investigate:

- Query ID correctness.
- Numeric validation.
- Whether the query belongs to the expected IBKR account.
- Error code 1014.

Do not retry an invalid Query ID automatically.

ISSUE: IBKR error 1018.

Investigate:

- Request rate.
- Whether repeated requests are being triggered.
- Whether retry behavior is functioning correctly.

The current helper retries up to five times with a
three-second delay.

ISSUE: IBKR error 1019.

The report is still being generated.

Investigate:

- Report generation time.
- Flex Query complexity.
- IBKR availability.
- Polling deadline and attempt limits.

ISSUE: Report retrieval timeout.

Investigate:

- Network connectivity.
- IBKR response latency.
- Request timeout configuration.
- Whether the polling deadline is being reached.

ISSUE: HTTP 503 during report retrieval.

Temporary server failure may be retryable.

Verify that polling retries only when the error is
classified as retryable.

ISSUE: Unexpected XML instead of CSV.

Investigate:

- Flex Query configuration.
- Report output format.
- Whether IBKR returned an error response.
- Whether the report reference code is valid.

ISSUE: Oversized response.

Investigate:

- Report size.
- Flex Query scope.
- Number of historical executions.
- Whether the configured size limit is appropriate.

Do not simply remove the response-size protection.

============================================================
16. FUTURE MAINTENANCE CHECKLIST
============================================================

Before modifying fetchFlexStatement.ts:

[ ] Understand whether the change affects SendRequest.
[ ] Understand whether the change affects GetStatement.
[ ] Review the structured error model.
[ ] Review retry classification.
[ ] Review polling limits.
[ ] Review timeout behavior.
[ ] Review response-size protection.
[ ] Review token and Query ID validation.
[ ] Check for accidental credential logging.
[ ] Add or update relevant unit tests.
[ ] Run the dedicated 19-test transport suite.
[ ] Run the full Vitest suite.
[ ] Run TypeScript validation.
[ ] Run the production build.
[ ] Run git diff --check.

Do not consider a transport change complete just because
a live IBKR request succeeds once.

The implementation must remain deterministic and
maintainable under both successful and failure conditions.

============================================================
17. CURRENT FINAL STATUS
============================================================

File:

lib/server/brokers/ibkr/fetchFlexStatement.ts

Dedicated Tests:

lib/server/brokers/ibkr/fetchFlexStatement.test.ts

Implementation Status:

COMPLETE

Dedicated Test Status:

19 / 19 PASSING

Full Project Test Status at December 27, 2026:

108 / 108 PASSING

TypeScript:

PASSING

Production Build:

PASSING

Git Diff Check:

PASSING

ARCHITECTURAL STATUS:

Shared IBKR Flex transport layer.

Used by downstream IBKR report consumers.

Trade parsing, execution persistence, and canonical ledger
management remain outside this module.

END OF MASTER NOTES



THIS IS OLD FILE TAHT WE WERE USING

function extractReferenceCode(
  xml: string
) {

  const match =
    xml.match(
      /<ReferenceCode>(.*?)<\/ReferenceCode>/
    );

  return match?.[1];
}

function sleep(
  ms: number
) {

  return new Promise(
    (resolve) =>
      setTimeout(
        resolve,
        ms
      )
  );
}

export async function
fetchFlexStatement(
  broker: any
) {

  const sendRequestUrl =
    `https://gdcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService.SendRequest?t=${broker.flex_token}&q=${broker.flex_query_id}&v=3`;

// =================================================
// REQUEST FLEX REPORT
// =================================================

const maxSendRequestAttempts =
  5;

const sendRequestRetryDelay =
  3000;

let referenceCode:
  string | undefined;

for (
  let attempt = 1;
  attempt <= maxSendRequestAttempts;
  attempt++
) {

  const sendResponse =
    await fetch(
      sendRequestUrl
    );

  const sendXml =
    await sendResponse.text();


  referenceCode =
    extractReferenceCode(
      sendXml
    );

  if (
    referenceCode
  ) {

    break;
  }

  // =============================================
  // IBKR RATE LIMIT
  // =============================================

  if (
    sendXml.includes(
      "<ErrorCode>1018</ErrorCode>"
    )
  ) {

    console.log(
      `IBKR rate limit hit. Retrying (${attempt}/${maxSendRequestAttempts})...`
    );

await sleep(
  sendRequestRetryDelay
);

    continue;
  }

console.error(
  "IBKR Flex SendRequest failed",
  {
    httpStatus: sendResponse.status,
    errorCode:
      sendXml.match(
        /<ErrorCode>(.*?)<\/ErrorCode>/
      )?.[1] ?? "unknown",
  }
);

throw new Error(
  "Failed to retrieve reference code"
);
}

if (
  !referenceCode
) {

throw new Error(
  `IBKR Flex SendRequest failed after ${maxSendRequestAttempts} attempts due to repeated rate limiting.`
);
}

  let finalXml =
    "";

  let reportReady =
    false;

const maxStatementPollAttempts =
  10;

for (
  let attempt = 0;
  attempt < maxStatementPollAttempts;
  attempt++
) {

    const getStatementUrl =
      `https://gdcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService.GetStatement?q=${referenceCode}&t=${broker.flex_token}&v=3`;

    const statementResponse =
      await fetch(
        getStatementUrl
      );

    const statementXml =
      await statementResponse.text();

    if (
      statementXml.includes(
        "ClientAccountID"
      )
    ) {

      finalXml =
        statementXml;

      reportReady =
        true;

      break;
    }

    await sleep(
      2000
    );
  }

  if (
    !reportReady
  ) {

    throw new Error(
      "IBKR report polling timeout"
    );
  }

  return finalXml;
}
