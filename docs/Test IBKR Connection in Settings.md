# ELITE X — IBKR TEST CONNECTION
# MASTER ENGINEERING NOTES

Last Updated: December 27, 2026
Status: Implemented and validated
Feature: IBKR Broker Connection Test
Location: Settings → Broker Sync → Add/Edit Broker

============================================================
1. PURPOSE — WHY WE BUILT THIS FEATURE
============================================================

The objective was to introduce a dedicated Test Connection
feature for IBKR broker accounts inside Elite X.

Before this feature, verifying an IBKR connection could
require relying on the normal broker synchronization process.

That is not ideal.

A user should be able to verify their broker configuration
before saving or running a normal synchronization.

We needed a separate diagnostic process capable of checking:

1. Whether the Flex Web Service token is accepted.
2. Whether the Flex Query ID is accepted.
3. Whether IBKR can generate and return the report.
4. Whether the returned report belongs to the configured
   broker account.

The feature needed to work for both:

- Adding a new IBKR connection.
- Editing an existing IBKR connection.

MOST IMPORTANT DESIGN DECISION:

Test Connection must never perform a normal broker sync.

It must not:

- Import executions.
- Parse executions into trades.
- Pair executions.
- Reconstruct logical trades.
- Write executions into Supabase.
- Write trades into Supabase.
- Modify the canonical execution ledger.
- Update broker last_sync_at.
- Change broker synchronization status.
- Trigger the normal Sync Now workflow.

It is an isolated diagnostic operation.

The goal is to verify the connection without changing
the user's trading data or synchronization state.

============================================================
2. ARCHITECTURE — HOW EVERYTHING WORKS
============================================================

The implementation has four main layers.

A. SETTINGS UI

The user interacts with the Test Connection functionality
inside the Edit Broker modal.

B. CLIENT REQUEST HANDLER

BrokerSyncSettings handles the authenticated request and
communicates with the dedicated API endpoint.

C. SERVER API ROUTE

The API route authenticates the user, validates the request,
resolves the appropriate Flex token, retrieves the report,
and creates diagnostic results.

D. FLEX REPORT INSPECTOR

A separate validator inspects the returned CSV report,
checks the required fields, and verifies the account ID.

The API route uses the shared IBKR transport helper to
communicate with IBKR.

The overall flow:

User clicks Test Connection
        |
        v
EditBrokerModal
        |
        v
BrokerSyncSettings
        |
        v
POST /api/broker-connections/test
        |
        v
Authenticate Supabase user
        |
        v
Validate request fields
        |
        v
Resolve Flex token
        |
        v
Verify saved broker ownership (edit mode)
        |
        v
fetchFlexStatement()
        |
        v
IBKR SendRequest
        |
        v
IBKR GetStatement
        |
        v
Retrieve CSV report
        |
        v
inspectFlexReport()
        |
        v
Validate report structure
        |
        v
Verify account identity
        |
        v
Return diagnostic results
        |
        v
EditBrokerModal displays results

IMPORTANT:

fetchFlexStatement.ts is a shared transport dependency.

Its implementation and its 19 dedicated tests are documented
separately in:

IBKR Flex Statement Transport — Master Engineering Notes.

Do not duplicate the transport implementation inside
the Test Connection API route.

============================================================
3. FILES CREATED AND MODIFIED
============================================================

NEW FILES CREATED FOR TEST CONNECTION:

1. app/api/broker-connections/test/route.ts

Purpose:
Dedicated API endpoint for testing IBKR broker connections.

Responsibilities:

- Authenticate the user.
- Validate the request.
- Verify broker ownership when editing.
- Resolve saved or replacement Flex credentials.
- Call the shared IBKR transport helper.
- Interpret transport errors.
- Validate the returned Flex report.
- Return structured diagnostics.

2. app/api/broker-connections/test/route.test.ts

Purpose:
Dedicated Vitest coverage for the Test Connection API.

Responsibilities:

- Mock Supabase authentication.
- Mock broker connection queries.
- Mock the shared Flex transport helper.
- Verify token resolution.
- Verify account validation responses.
- Check that the endpoint does not perform database writes
  in the tested scenarios.

3. lib/server/brokers/ibkr/inspectFlexReport.ts

Purpose:
Dedicated CSV report inspection module.

Responsibilities:

- Validate report headers.
- Check required fields.
- Detect CSV parsing errors.
- Extract account IDs.
- Compare returned account IDs with the configured account.
- Handle valid reports containing zero executions.

This was extracted from the API route so report validation
remains independently testable and maintainable.

4. lib/server/brokers/ibkr/inspectFlexReport.test.ts

Purpose:
Dedicated unit tests for the CSV report inspector.

Responsibilities:

- Test valid report structures.
- Test header-only reports.
- Test account matching.
- Test account mismatches.
- Test missing required fields.
- Test missing symbol or price fields.
- Test malformed CSV.

MODIFIED EXISTING FILES:

5. components/settings/broker-sync/EditBrokerModal.tsx

Purpose:
Integrates Test Connection into the existing broker modal.

Responsibilities:

- Add/edit mode awareness.
- Determine whether a new Flex token should be supplied.
- Support using the saved token in edit mode.
- Manage loading and diagnostic result states.
- Display four diagnostic categories.
- Display Passed, Failed, Not Verified and Not Tested.
- Clear outdated results when configuration changes.
- Prevent stale asynchronous results from replacing
  results belonging to a newer configuration.

6. components/settings/sections/BrokerSyncSettings.tsx

Purpose:
Connects the modal to the dedicated server endpoint.

Responsibilities:

- Obtain the authenticated Supabase session.
- Build the Test Connection request.
- Include broker ID when editing.
- Send account ID and Query ID.
- Send a replacement token only when provided.
- Call the dedicated API endpoint.
- Validate the response structure.
- Return diagnostic results to the modal.

SHARED TRANSPORT DEPENDENCY:

7. lib/server/brokers/ibkr/fetchFlexStatement.ts

This shared helper was also updated during this work.

Its transport responsibilities are documented separately.

8. lib/server/brokers/ibkr/fetchFlexStatement.test.ts

Dedicated transport tests for the shared IBKR helper.

These are not Test Connection API tests.

DOCUMENTATION:

9. docs/notes.md

The project master notes were updated as part of the
overall implementation.

============================================================
4. ADD MODE VS EDIT MODE — TOKEN HANDLING
============================================================

This was an important part of the implementation.

The feature must handle saved and replacement credentials
without accidentally overwriting the user's existing token.

ADD MODE:

When adding a new broker:

- There is no saved broker record to retrieve credentials from.
- The user must provide a Flex token.
- The modal sends the supplied token.
- The API validates it.
- The API uses that token for the test.
- The test does not insert a broker record.

The user must still explicitly save the broker afterward.

EDIT MODE — USE EXISTING SAVED TOKEN:

When editing an existing broker:

- The user does not need to re-enter the saved token.
- The modal can test using the existing saved credential.
- The client omits flexToken from the request.
- The server retrieves the saved token from the existing
  broker connection record.

EDIT MODE — REPLACE TOKEN:

When the user chooses to provide a replacement token:

- The modal sends the newly entered token.
- The API uses that token for the test.
- The saved token is not used as a fallback when an explicit
  replacement token was supplied.
- The replacement token is not persisted by Test Connection.

This separation is intentional.

Testing a replacement token is not the same as saving it.

The normal Save Broker workflow remains responsible for
persisting updated credentials.

EXPLICITLY EMPTY TOKEN:

An explicitly supplied empty or whitespace-only replacement
token is rejected.

The API must not silently fall back to the saved token when
the user explicitly submitted an empty replacement token.

This behavior was added and tested.

============================================================
5. API ROUTE — SECURITY AND VALIDATION
============================================================

Endpoint:

POST /api/broker-connections/test

Runtime:

Node.js

Response caching:

Cache-Control: no-store

AUTHENTICATION:

The route reads the Authorization header.

It expects:

Bearer <Supabase access token>

The route creates a Supabase client using the public URL
and anonymous key, then calls:

supabase.auth.getUser(accessToken)

The authenticated user ID is obtained from Supabase.

The route does not trust a user ID supplied by the client.

BROKER OWNERSHIP:

When brokerId is provided, the route retrieves the broker
connection using:

- broker ID.
- authenticated user ID.

The query is scoped by both values.

The selected fields are:

id, user_id, flex_token

If the record does not exist or does not belong to the
authenticated user, the route returns HTTP 404.

This prevents a user from testing another user's broker
connection by supplying a different broker ID.

REQUEST VALIDATION:

The current implementation validates:

- Request JSON structure.
- Broker account ID.
- Flex Query ID.
- Broker connection ID.
- Flex token type.
- Flex token length.
- Flex token control characters.

Current constraints:

Broker Account ID:
- Required.
- Maximum 64 characters.
- Control characters rejected.

Flex Query ID:
- Required.
- Numeric only.
- Between 1 and 32 digits.

Broker ID:
- Maximum 128 characters.

Flex token:
- Maximum 256 characters.
- Control characters rejected.

An explicitly supplied empty token is rejected.

============================================================
6. IBKR REQUEST — REUSING THE SHARED HELPER
============================================================

The API route calls:

fetchFlexStatement({
  flex_token: flexToken,
  flex_query_id: queryId,
});

The shared helper manages:

1. SendRequest.
2. Reference code retrieval.
3. GetStatement.
4. Report polling.
5. IBKR errors.
6. Network errors.
7. Timeouts.
8. Response-size validation.

The Test Connection route does not implement its own
IBKR HTTP request logic.

This is important because we want one consistent
IBKR transport implementation across Elite X.

NORMAL SYNC AND TEST CONNECTION MUST REUSE THE SAME
TRANSPORT HELPER.

However, their downstream responsibilities are different.

Normal Sync:
- Retrieves the report.
- Continues into the normal import and execution pipeline.

Test Connection:
- Retrieves the report.
- Inspects its structure.
- Verifies account identity.
- Returns diagnostics.
- Stops.

The Test Connection route must never continue into
the execution import pipeline.

============================================================
7. FOUR DIAGNOSTIC CATEGORIES
============================================================

The UI displays four diagnostic categories.

1. FLEX TOKEN
2. FLEX QUERY
3. DATA RETRIEVAL
4. ACCOUNT VERIFICATION

Each diagnostic has:

- status
- message

Possible statuses:

passed
failed
not_verified

The UI also displays Not Tested when a result has not
been produced yet.

------------------------------------------------------------
7.1 FLEX TOKEN
------------------------------------------------------------

Determines whether IBKR accepted the Flex Web Service
credentials.

Token-related IBKR errors:

1012 — Expired Flex token.
1015 — Invalid Flex token.

When the transport reaches the GetStatement stage,
SendRequest has already succeeded.

Therefore, the token and query diagnostics can be marked
as passed even when GetStatement subsequently fails.

------------------------------------------------------------
7.2 FLEX QUERY
------------------------------------------------------------

Determines whether IBKR accepted the supplied Flex Query ID.

Relevant error:

1014 — Invalid Flex Query ID.

An error at GetStatement stage means SendRequest already
accepted the request, so the Flex Query diagnostic is passed.

------------------------------------------------------------
7.3 DATA RETRIEVAL
------------------------------------------------------------

Determines whether the report was successfully retrieved
and whether its basic CSV structure passed inspection.

A transport failure results in Data Retrieval Failed.

A malformed or structurally invalid CSV report also results
in Data Retrieval Failed.

A successfully retrieved report with valid headers can
pass Data Retrieval even when the report contains zero
execution rows.

IMPORTANT:

Data Retrieval Passed does not mean the complete normal
trade-import pipeline has been executed or validated.

It means the connection test successfully retrieved the
report and the report passed the limited structural checks
implemented by inspectFlexReport.ts.

------------------------------------------------------------
7.4 ACCOUNT VERIFICATION
------------------------------------------------------------

Determines whether the account ID in the returned report
matches the configured Broker Account ID.

The validator reads:

ClientAccountID

It collects account IDs from returned CSV rows and compares
them with the expected account ID.

Comparison is case-insensitive.

Possible outcomes:

PASSED:
Returned account IDs match the configured account.

FAILED:
At least one returned account ID does not match.

NOT VERIFIED:
No account IDs were present in the returned rows, so
identity could not be confirmed.

============================================================
8. IMPORTANT ACCOUNT VERIFICATION BEHAVIOR
============================================================

There are three important scenarios.

SCENARIO A — REPORT CONTAINS EXECUTIONS FOR THE CORRECT ACCOUNT

Example:

Configured account:
U1234567

Returned CSV account:
U1234567

Expected diagnostics:

Flex Token: Passed
Flex Query: Passed
Data Retrieval: Passed
Account Verification: Passed

Overall result:

Success.

HTTP status:

200.

SCENARIO B — REPORT CONTAINS ZERO EXECUTIONS

This was an important edge case we specifically handled.

A Flex report may contain valid headers but no execution rows.

In this case:

- The report is successfully retrieved.
- The required headers are validated.
- No account IDs are found in the rows.
- Account identity cannot be verified.

Expected diagnostics:

Flex Token: Passed
Flex Query: Passed
Data Retrieval: Passed
Account Verification: Not Verified

Overall result:

Success.

HTTP status:

200.

IMPORTANT:

Not Verified is not the same as Failed.

A report with zero activity should not automatically
be treated as a broken IBKR connection.

The connection test can succeed while clearly telling
the user that account identity could not be confirmed.

SCENARIO C — REPORT CONTAINS A DIFFERENT ACCOUNT

Configured account:

U1234567

Returned CSV account:

U9999999

Expected diagnostics:

Flex Token: Passed
Flex Query: Passed
Data Retrieval: Passed
Account Verification: Failed

Overall result:

Failure.

HTTP status:

422.

The report itself was successfully retrieved and its
structure was valid.

The failure is specifically account identity.

This distinction is important when troubleshooting.

============================================================
9. ERROR 1016 — ACCOUNT REJECTION
============================================================

IBKR error 1016 means the account associated with the
Flex request is invalid.

We added explicit account-rejection handling.

When error 1016 occurs during SendRequest:

- Flex Token is not automatically marked as failed.
- Flex Query is not automatically marked as failed.
- Account Verification is marked Failed.
- Data Retrieval is marked Failed because the report
  could not be retrieved.
- The API returns HTTP 422.

This gives the user a more useful diagnostic instead
of displaying an undifferentiated connection error.

The route maps these credential/account errors to HTTP 422:

1012
1014
1015
1016

Other transport failures generally return HTTP 502.

Other API response categories include:

400 — Invalid request or credentials supplied locally.
401 — Unauthorized.
404 — Broker connection not found or not owned.
422 — IBKR validation or report/account validation failure.
500 — Unexpected server-side failure.
502 — Upstream transport failure.

============================================================
10. CSV REPORT INSPECTOR
============================================================

File:

lib/server/brokers/ibkr/inspectFlexReport.ts

Library:

Papa Parse

This module was separated from the API route to keep
CSV inspection independent of HTTP, Supabase and UI logic.

Its job is not to reconstruct trades.

Its job is to inspect the structure of the retrieved CSV
and identify the returned account IDs.

CSV HEADER VALIDATION:

The current implementation requires these fields:

ClientAccountID
LevelOfDetail
Date/Time
Buy/Sell
Quantity

It also requires one symbol field:

Symbol
or
UnderlyingSymbol

And one price field from:

T. Price
Trade Price
TradePrice
Price

If required fields are missing, report inspection fails.

CSV parsing errors also cause inspection to fail.

UTF-8 BOM handling:

The inspector removes a leading UTF-8 BOM before parsing.

EMPTY REPORT HANDLING:

The inspector extracts the CSV header independently
from execution-row parsing.

This was necessary because a header-only CSV does not
produce a normal execution-row callback in Papa Parse
streaming mode.

The original implementation attempted to obtain headers
from the streaming parser's metadata.

That approach failed for a header-only report.

We corrected this by using two separate parsing operations:

1. A header-only parse using:
   header: false
   preview: 1
   skipEmptyLines: true

2. A streaming parse using:
   header: true
   skipEmptyLines: true

The first operation identifies headers even when there
are zero data rows.

The second operation collects account IDs from data rows.

This change allows valid empty reports to be distinguished
from malformed reports.

ACCOUNT IDENTITY:

The inspector collects unique account IDs using a Set.

If no account IDs are found:

valid = true
accountStatus = not_verified

If account IDs exist but do not match the expected account:

valid = true
accountStatus = failed

If all account IDs match:

valid = true
accountStatus = passed

The API route uses both the structural validity and account
status to determine the overall result.

============================================================
11. TEST CONNECTION UI BEHAVIOR
============================================================

Primary UI File:

components/settings/broker-sync/EditBrokerModal.tsx

Parent Integration:

components/settings/sections/BrokerSyncSettings.tsx

The modal manages:

- isTokenReplacementMode
- isTestingConnection
- connectionTestResult
- isSaving
- testRequestIdRef

TOKEN SOURCE DECISION:

The modal determines whether a token should be sent.

Add mode:
A token must be supplied.

Edit mode:
The saved token is used by default.

Edit mode with replacement:
The newly entered token is supplied.

LOCAL VALIDATION:

The modal prevents an empty new/replacement token from
being submitted.

It also prevents Test Connection from running while
another test or Save operation is active.

LOADING STATE:

The modal sets isTestingConnection to true while the
request is in progress.

The state is reset after the request finishes.

STALE REQUEST PROTECTION:

The implementation uses testRequestIdRef.

Each test receives a request ID.

When the modal configuration changes, the current request
ID is invalidated.

A response from an older configuration is ignored.

This prevents a delayed request from showing results
for credentials or account details that the user has
already changed.

RESULT RESET:

Previous diagnostics are cleared when relevant configuration
changes or when the modal closes.

This avoids displaying stale Passed statuses after the
user changes the Flex token, Query ID or account ID.

PARENT REQUEST HANDLER:

BrokerSyncSettings performs the authenticated request.

It:

1. Retrieves the current Supabase session.
2. Requires an access token.
3. Requires a selected broker ID in edit mode.
4. Builds the request body.
5. Sends a POST request to:
   /api/broker-connections/test
6. Supplies the Bearer access token.
7. Validates that the response is an object with a
   boolean success property.
8. Returns the diagnostic result to the modal.

The handler does not call the normal Sync Now endpoint.

============================================================
12. DATABASE AND EXECUTION LEDGER SAFETY
============================================================

This is one of the most important architectural boundaries.

Test Connection is a read-only diagnostic operation.

In edit mode, the API performs a read-only lookup of the
broker connection to:

- Confirm ownership.
- Retrieve the saved Flex token when needed.

It does not write the supplied replacement token.

It does not change the broker record.

It does not persist the returned Flex report.

It does not create executions or trades.

It does not invoke the canonical execution ledger.

It does not invoke the IBKR parser or logical trade pairing.

It does not update synchronization timestamps or statuses.

The normal Save Broker workflow remains separate.

The normal Sync Now workflow remains separate.

DO NOT MERGE THESE RESPONSIBILITIES IN FUTURE WORK.

The connection diagnostic must remain independent
from the import and synchronization pipeline.

============================================================
13. API ROUTE TESTS
============================================================

Test File:

app/api/broker-connections/test/route.test.ts

Framework:

Vitest 4.1.11

TEST COUNT:

9 tests passing.

The route tests mock:

- Supabase client creation.
- Supabase authentication.
- Supabase Admin broker lookup.
- fetchFlexStatement.

They do not perform a real IBKR network request.

The nine test scenarios:

1. Rejects requests without authentication.

Verifies:

- HTTP 401.
- Unauthorized response.
- No IBKR transport call.

2. Uses the saved Flex token when no replacement token
is supplied.

Verifies:

- Broker record lookup.
- User-scoped broker lookup.
- Saved token passed to fetchFlexStatement.
- No database mutations.

3. Uses a supplied replacement token instead of the
saved token.

Verifies that the newly supplied token is passed to
the shared transport helper.

4. Rejects an explicitly empty replacement token.

Verifies:

- HTTP 400.
- No broker lookup.
- No IBKR request.

5. Rejects a broker connection that does not belong
to the authenticated user.

Verifies:

- Broker ID filtering.
- Authenticated user ID filtering.
- HTTP 404.
- No IBKR request.

6. Successfully validates a report with zero executions.

Verifies:

- HTTP 200.
- Overall success.
- Data Retrieval Passed.
- Account Verification Not Verified.
- No database mutations.

7. Successfully verifies a report containing the
configured account.

Verifies:

- HTTP 200.
- Overall success.
- Flex Token Passed.
- Flex Query Passed.
- Data Retrieval Passed.
- Account Verification Passed.
- No database mutations.

8. Rejects a report containing a different account.

Verifies:

- HTTP 422.
- Overall failure.
- Data Retrieval Passed.
- Account Verification Failed.
- No database mutations.

9. Returns account verification failure when IBKR
rejects error 1016.

Verifies:

- HTTP 422.
- Account Verification Failed.
- Data Retrieval Failed.
- No database mutations.

These tests provide coverage for the principal API
success and failure paths.

============================================================
14. CSV INSPECTOR UNIT TESTS
============================================================

Test File:

lib/server/brokers/ibkr/inspectFlexReport.test.ts

Framework:

Vitest 4.1.11

TEST COUNT:

7 tests passing.

Test scenarios:

1. Valid report containing an execution.

Verifies valid CSV structure and account matching.

2. Header-only report.

Verifies that an empty report is structurally valid
but account identity is Not Verified.

3. Case-insensitive account matching.

Verifies that account comparison is not case-sensitive.

4. Different account ID.

Verifies account verification failure.

5. Missing required header.

Verifies that the report is structurally invalid.

6. Missing symbol or price field.

Verifies that required execution information is present.

7. Malformed CSV.

Verifies that parsing errors cause report inspection failure.

============================================================
15. SHARED TRANSPORT TESTS — SEPARATE COVERAGE
============================================================

File:

lib/server/brokers/ibkr/fetchFlexStatement.test.ts

Test count:

19 tests passing.

These tests are part of the shared IBKR transport layer.

They are not included in the 16 Test Connection-specific
tests above.

They cover:

- Successful SendRequest/GetStatement retrieval.
- IBKR V3 endpoints.
- User-Agent header.
- HTTP response validation.
- Error 1018 retry.
- Retry attempt limits.
- Credential validation.
- Invalid Query ID behavior.
- Report polling.
- Non-retryable report errors.
- Temporary HTTP 503 responses.
- Maximum polling attempts.
- UTF-8 BOM removal.
- Unexpected XML responses.
- Response-size limits.
- Network timeout conversion.
- Unknown IBKR error messages.

See the separate:

IBKR Flex Statement Transport — Master Engineering Notes.

============================================================
16. VALIDATION PERFORMED — DECEMBER 27, 2026
============================================================

FOCUSED API ROUTE TEST:

Command:

npx vitest run app/api/broker-connections/test/route.test.ts

Result:

Test Files: 1 passed
Tests: 9 passed

CSV INSPECTOR TESTS:

Command:

npx vitest run lib/server/brokers/ibkr/inspectFlexReport.test.ts

Result:

Test Files: 1 passed
Tests: 7 passed

SHARED TRANSPORT TESTS:

Command:

npx vitest run lib/server/brokers/ibkr/fetchFlexStatement.test.ts

Result:

Test Files: 1 passed
Tests: 19 passed

FULL PROJECT VALIDATION:

Commands:

npx tsc --noEmit
npx vitest run
npm run build
git diff --check

Results:

TypeScript:
PASSED

Full Vitest suite:

Test Files: 13 passed
Tests: 108 passed

Production Build:

PASSED

Build environment:

Next.js 16.2.6
Turbopack

Static page generation:

33 / 33 pages generated successfully.

Git Diff Check:

PASSED

IMPORTANT:

The 108 tests include the route tests, CSV inspector tests,
transport tests and the existing project tests.

The Test Connection-specific coverage is:

9 API route tests
7 CSV inspector tests

Total: 16 feature-specific automated tests.

The 19 shared transport tests are separate.

============================================================
17. KNOWN TESTING LIMITATIONS
============================================================

The automated tests use mocked dependencies.

The API route tests do not contact a live IBKR server.

The CSV inspector tests use controlled CSV fixtures.

The shared transport tests use mocked HTTP responses.

The UI files passed the project's TypeScript and production
build validation, but no separate automated component
test suite or browser-level end-to-end suite was recorded
for the modal interactions.

Therefore:

108 passing tests demonstrate that the implemented
automated test cases pass.

They do not prove that every possible live IBKR report,
query configuration or account configuration will work.

A live broker connection should still be tested when
appropriate, without importing executions or initiating
a normal synchronization.

============================================================
18. IMPORTANT FUTURE MAINTENANCE RULES
============================================================

RULE 1 — KEEP TEST CONNECTION SEPARATE FROM NORMAL SYNC

Never call the normal broker synchronization endpoint
from the Test Connection handler.

RULE 2 — REUSE THE SHARED TRANSPORT

Always use fetchFlexStatement().

Do not implement a second IBKR HTTP client for diagnostics.

RULE 3 — DO NOT WRITE TO THE DATABASE

Test Connection must not insert, update, upsert or delete
broker, execution or trade records.

Read-only broker lookup for ownership and saved-token
resolution is permitted.

RULE 4 — DO NOT IMPORT EXECUTIONS

Never invoke:

- parseIBKR
- pairTrades
- logical trade reconstruction
- execution persistence
- trade persistence

The test is not an import operation.

RULE 5 — PRESERVE TOKEN SOURCE BEHAVIOR

Edit mode without a replacement token must use the saved
token.

Edit mode with an explicit replacement token must use
the replacement token.

An explicitly empty replacement must be rejected.

Do not silently fall back to saved credentials.

RULE 6 — PRESERVE ACCOUNT VERIFICATION

A report with no execution rows can be valid while account
verification remains Not Verified.

Do not treat Not Verified as Failed.

A report containing a different account must fail
account verification even if its CSV structure is valid.

RULE 7 — PRESERVE STRUCTURED DIAGNOSTICS

Keep the four diagnostic categories independent:

- flexToken
- flexQuery
- dataRetrieval
- accountVerification

Do not collapse all errors into one generic connection
status.

RULE 8 — PRESERVE ASYNC REQUEST PROTECTION

Keep stale-request protection in the modal.

A result from an outdated account or credential
configuration must not replace the current result.

RULE 9 — PROTECT CREDENTIALS

Never log:

- Flex tokens.
- Credential-bearing request URLs.
- Raw Flex reports.
- Request bodies containing secrets.

RULE 10 — KEEP REPORT INSPECTION SEPARATE

CSV inspection belongs in inspectFlexReport.ts.

Do not move it back into the API route unless there
is a strong architectural reason.

============================================================
19. FUTURE TROUBLESHOOTING GUIDE
============================================================

PROBLEM: Test Connection says Unauthorized.

Check:

- Current Supabase session.
- Whether an access token exists.
- Whether the Bearer header is being sent.
- Supabase authentication environment variables.
- Whether getUser(accessToken) succeeds.

PROBLEM: Broker connection not found.

Check:

- Selected broker ID.
- Authenticated user's ownership.
- Whether the broker record exists.
- Whether the broker belongs to the authenticated user.

PROBLEM: Flex token rejected.

Check:

- Saved token.
- Replacement token.
- Token expiration.
- IBKR Flex Web Service activation.
- Error 1012 or 1015.

PROBLEM: Flex Query rejected.

Check:

- Query ID supplied by the modal.
- Whether it is numeric.
- Whether it is the correct Query ID.
- IBKR error 1014.

PROBLEM: Data Retrieval failed.

Check:

- fetchFlexStatement result.
- SendRequest/GetStatement stage.
- IBKR transport error.
- Returned CSV structure.
- Missing required headers.
- CSV parsing errors.

PROBLEM: Account Verification failed.

Check:

- Configured brokerAccountId.
- CSV ClientAccountID values.
- Whether the Flex Query returns the intended account.
- Whether multiple account IDs are included in the report.
- IBKR error 1016.

PROBLEM: Account Verification says Not Verified.

Check whether the report contains any execution rows.

A valid header-only report contains no account IDs to compare.

This is not automatically a connection failure.

PROBLEM: Diagnostics show old results after changing
credentials or account details.

Check:

- Modal state reset behavior.
- testRequestIdRef invalidation.
- Whether an outdated asynchronous response is being applied.

PROBLEM: Test Connection unexpectedly changes broker state.

Investigate the API route immediately.

Verify that:

- No insert call was added.
- No update call was added.
- No upsert call was added.
- No delete call was added.
- No sync endpoint is being invoked.
- No last_sync fields are being modified.

This would violate the core design boundary.

============================================================
20. KNOWN FUTURE HARDENING OPPORTUNITIES
============================================================

The implementation passed the current validation, but
the following areas could receive additional coverage.

1. Add tests for all malformed request-field combinations.

2. Add tests for missing Supabase environment configuration.

3. Add tests for unexpected server errors and transport 502
   responses.

4. Add a test for broker lookup database failures.

5. Add a test proving that an explicitly supplied replacement
   token is never replaced by the saved token when the
   supplied value is invalid.

6. Add broader account verification coverage for reports
   containing multiple account IDs.

7. Add browser-level tests for:
   - Add mode.
   - Edit mode using saved token.
   - Edit mode using replacement token.
   - Empty token validation.
   - Stale request invalidation.
   - Diagnostic result rendering.

8. Consider stricter handling of brokerId values so that
   malformed edit-mode identifiers cannot be interpreted
   as Add mode.

9. Keep the CSV required-field list aligned with the actual
   IBKR Flex Query output configuration.

Do not change validation requirements based solely on an
assumed IBKR report format. Test against actual report
headers and update the fixture tests alongside the code.

============================================================
21. IMPORTANT FILE RELATIONSHIPS
============================================================

Test Connection API:

app/api/broker-connections/test/route.ts

API route tests:

app/api/broker-connections/test/route.test.ts

CSV inspection:

lib/server/brokers/ibkr/inspectFlexReport.ts

CSV inspection tests:

lib/server/brokers/ibkr/inspectFlexReport.test.ts

Shared IBKR transport:

lib/server/brokers/ibkr/fetchFlexStatement.ts

Shared transport tests:

lib/server/brokers/ibkr/fetchFlexStatement.test.ts

Modal:

components/settings/broker-sync/EditBrokerModal.tsx

Parent settings integration:

components/settings/sections/BrokerSyncSettings.tsx

The transport helper has its own separate master notes.

When investigating a future Test Connection issue, first
identify which layer is failing:

1. Modal state and token selection.
2. Parent client request handler.
3. API authentication and request validation.
4. Broker ownership and token resolution.
5. Shared IBKR transport.
6. CSV report inspection.
7. Diagnostic response handling.

This separation makes debugging more deterministic.

============================================================
22. FINAL IMPLEMENTATION STATUS
============================================================

FEATURE:

IBKR Test Connection

STATUS:

IMPLEMENTED AND VALIDATED

NEW FEATURE FILES:

- app/api/broker-connections/test/route.ts
- app/api/broker-connections/test/route.test.ts
- lib/server/brokers/ibkr/inspectFlexReport.ts
- lib/server/brokers/ibkr/inspectFlexReport.test.ts

MODIFIED UI FILES:

- components/settings/broker-sync/EditBrokerModal.tsx
- components/settings/sections/BrokerSyncSettings.tsx

SHARED DEPENDENCY:

- lib/server/brokers/ibkr/fetchFlexStatement.ts

FEATURE-SPECIFIC TESTS:

16 / 16 PASSING

SHARED TRANSPORT TESTS:

19 / 19 PASSING

FULL PROJECT TESTS:

108 / 108 PASSING

TYPESCRIPT:

PASSED

PRODUCTION BUILD:

PASSED

STATIC PAGE GENERATION:

33 / 33

GIT DIFF CHECK:

PASSED

CORE ARCHITECTURAL GUARANTEE:

Test Connection retrieves and validates an IBKR Flex report
without triggering a normal synchronization or modifying
the canonical execution ledger.

NORMAL BROKER SYNC REMAINS A SEPARATE OPERATION.

END OF MASTER NOTES