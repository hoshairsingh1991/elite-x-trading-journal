# ELITE X TRADING JOURNAL
# MASTER CHECKPOINT — BROKER CONNECTION LIFECYCLE, SECURITY & PRODUCTION DEPLOYMENT

**Checkpoint:** December 27–28, 2026
**Project:** Elite X Trading Journal
**Module:** Broker Sync / Interactive Brokers (IBKR)
**Status:** DEPLOYED — CORE LIFECYCLE TESTING SUCCESSFUL
**Git branch:** `main`

---

# 1. EXECUTIVE SUMMARY

This development session focused on completing the Broker Sync connection lifecycle and securing the entire IBKR integration.

Previously, Elite X supported adding and editing IBKR connections, but it did not have a complete and safe connection lifecycle.

The objective was to implement a production-grade system covering:

1. Secure broker authentication.
2. Adding a new IBKR account.
3. Editing an existing broker connection.
4. Replacing Flex credentials safely.
5. Testing IBKR credentials without saving them.
6. Archiving broker connections instead of permanently deleting them.
7. Restoring previously archived accounts.
8. Preserving historical executions and trading records.
9. Preventing duplicate broker connections.
10. Protecting execution synchronization from stale requests.
11. Restricting direct access to sensitive broker credentials.
12. Restricting database mutations through privileged RPC functions.

The implementation is now deployed to production.

The Supabase database migration was successfully applied, the application was deployed through Vercel, and the main Broker Sync lifecycle was tested against the production database using the local development application.

**Core result:** Add, Test Connection, Edit, Rename, Archive, Restore, historical data preservation, and duplicate account protection have all been exercised successfully.

---

# 2. TECHNOLOGY AND DEPLOYMENT ENVIRONMENT

Application stack:

- Next.js 16.2.6
- React
- TypeScript
- Tailwind CSS
- Supabase
- PostgreSQL
- Vitest 4.1.11
- Vercel
- Interactive Brokers Flex Web Service

Production database:

- Supabase project reference: `vybvulhekvirefnujijh`
- Supabase hostname: `vybvulhekvirefnujijh.supabase.co`

Important environment discovery:

The local `.env.local` file points to the same Supabase project as the linked Supabase CLI project.

Verified using:

```bash
cat supabase/.temp/project-ref
```

And inspection of `NEXT_PUBLIC_SUPABASE_URL`.

Both returned:

```text
vybvulhekvirefnujijh
```

**IMPORTANT: LOCALHOST IS CONNECTED TO PRODUCTION SUPABASE.**

Running:

```bash
npm run dev
```

and opening:

```text
http://localhost:3000
```

does not create an isolated database environment.

Any database changes performed through localhost affect the production Supabase project.

This was relevant during the production smoke tests performed in this session.

For future development, consider creating an isolated staging Supabase project before testing destructive account operations or execution replacement.

---

# 3. ARCHITECTURAL DECISIONS

## 3.1 Canonical broker connection lifecycle

Broker connections now follow a controlled lifecycle.

```text
                  ADD BROKER
                       |
                       v
             Validate Input / Auth
                       |
                       v
             CREATE OR RESTORE RPC
                       |
              +--------+--------+
              |                 |
              v                 v
         New Account       Archived Account
              |                 |
              v                 v
          INSERT ROW       RESTORE SAME ROW
              |            VERSION INCREMENT
              |                 |
              +--------+--------+
                       |
                       v
                ACTIVE CONNECTION
                       |
            +----------+----------+
            |                     |
            v                     v
        EDIT CONFIG          ARCHIVE
            |                     |
            v                     v
      UPDATE RPC          ARCHIVE RPC
            |                     |
      VERSION + 1          VERSION + 1
                                  |
                                  v
                            INACTIVE ROW
                            deleted_at SET
                            TOKEN CLEARED
                            QUERY ID CLEARED
                                  |
                                  v
                          HISTORICAL DATA
                            PRESERVED
```

The database is the canonical authority for broker connection state.

The application does not directly insert, edit, or delete broker connection records through ordinary authenticated client operations.

Lifecycle changes are performed through privileged database RPC functions.

## 3.2 Soft archive instead of hard delete

We deliberately chose soft deletion.

An archived connection remains in `public.broker_connections`.

It is not physically deleted.

Archive behavior:

- `is_active = false`
- `deleted_at = current timestamp`
- `flex_token = ''`
- `flex_query_id = ''`
- `connection_version = connection_version + 1`

Preserved fields and data:

- Broker connection UUID.
- User ownership.
- Broker identity.
- Broker account ID.
- Account alias.
- Historical synchronization metadata.
- Existing executions.
- Existing trades.
- Commissions.
- Historical P&L.
- Other account-related trading history.

This prevents deleting a broker connection from accidentally deleting the user's trading history.

## 3.3 Restore existing accounts

When a user adds an account that already exists in archived state:

- The original database record is restored.
- The existing UUID is retained.
- New Flex credentials are stored.
- `deleted_at` becomes NULL.
- `is_active` becomes TRUE.
- `connection_version` increments.

A new row should not be created for an account that already has an archived record.

## 3.4 Duplicate account protection

A user cannot create another active broker connection for the same broker account.

The database handles this using the unique constraint on:

```sql
(user_id, broker_account_id)
```

An active duplicate raises PostgreSQL SQLSTATE:

```text
23505
```

The backend translates that into HTTP 409:

```text
This broker account is already connected.
```

This protection exists at the database layer, not only in the UI.

## 3.5 Immutable broker account identity

The Broker Account ID cannot be changed through Edit.

Editing is limited to:

- Account alias.
- Flex Query ID.
- Optional Flex Token replacement.

To change a broker account identity, the user must add the new account and archive the old connection.

This avoids changing the identity associated with historical execution records.

---

# 4. DATABASE MIGRATION

## Migration applied

```text
supabase/migrations/20261228001130_broker_connection_lifecycle_crud.sql
```

Migration name:

```text
20261228001130_broker_connection_lifecycle_crud
```

Status:

**SUCCESSFULLY APPLIED TO REMOTE SUPABASE.**

Command used:

```bash
npx supabase db push --linked
```

Supabase output:

```text
Applying migration 20261228001130_broker_connection_lifecycle_crud.sql...
Finished supabase db push.
```

## 4.1 New database columns

Added to:

```sql
public.broker_connections
```

Columns:

```sql
deleted_at timestamptz,
connection_version integer NOT NULL DEFAULT 1
```

Constraints:

```sql
CHECK (connection_version >= 1)
```

Archived credential consistency constraint:

```sql
CHECK (
    deleted_at IS NULL
    OR (
        is_active IS FALSE
        AND flex_token = ''
        AND flex_query_id = ''
    )
)
```

This ensures an archived connection cannot retain its Flex credentials.

## 4.2 Database RPC functions

Four privileged RPC functions are used.

### A. create_or_restore_broker_connection

Arguments:

```text
p_user_id
p_broker
p_account_alias
p_broker_account_id
p_flex_query_id
p_flex_token
```

Returns:

```text
uuid
```

Responsibilities:

- Validate input.
- Normalize account information.
- Insert a new connection when no account exists.
- Restore the same record when the account is archived.
- Replace credentials during restoration.
- Increment the connection version when restoring.
- Reject duplicates when the account is already active.

Duplicate error:

```text
23505
```

### B. update_broker_connection

Arguments:

```text
p_user_id
p_broker_connection_id
p_account_alias
p_flex_query_id
p_replace_flex_token
p_flex_token
```

Returns:

```text
integer
```

Responsibilities:

- Update account alias.
- Update Flex Query ID.
- Replace Flex Token only when explicitly requested.
- Keep Broker Account ID immutable.
- Reject archived or missing connections.
- Increment connection version.

The token replacement flag controls whether the saved token is updated.

### C. archive_broker_connection

Arguments:

```text
p_user_id
p_broker_connection_id
```

Returns:

```text
integer
```

Responsibilities:

- Validate ownership.
- Lock the broker connection row.
- Mark the connection inactive.
- Set `deleted_at`.
- Clear Flex Token.
- Clear Flex Query ID.
- Increment connection version.
- Preserve historical data.

Repeated archive operations are idempotent.

### D. replace_broker_executions_atomically

New arguments:

```text
p_user_id
p_broker_connection_id
p_connection_version
p_account
p_execution_dates
p_executions
```

Returns:

```text
integer
```

This RPC is the most important synchronization safeguard.

It validates:

- User ID.
- Broker connection ID.
- Connection version.
- Broker account.
- Requested execution dates.
- Execution JSON array.
- Non-empty replacement payload.
- Incoming execution account identity.
- Incoming execution date identity.
- Incoming contract identity.

It then locks and validates the broker connection before replacing executions.

The RPC rejects a connection that is:

- Archived.
- Inactive.
- Owned by another user.
- Associated with a different broker account.
- Operating with an outdated connection version.

Manual executions are excluded from deletion.

The replacement process also excludes records with NULL contract keys and keys beginning with:

```text
MANUAL-
```

The previous RPC signature was revoked because it did not include the broker connection ID or connection version required for lifecycle protection.

---

# 5. DATABASE SECURITY AND PERMISSIONS

The migration significantly restricts direct access to `broker_connections`.

## 5.1 Authenticated users

Authenticated users have read access to an approved set of non-secret columns.

The Flex Token is explicitly excluded.

Authenticated users cannot directly:

- Insert broker connections.
- Update broker connections.
- Delete broker connections.
- Modify Flex credentials.
- Change connection versions.
- Modify archive state.

## 5.2 Service role

The service role receives:

- Full SELECT access to broker connection records for server-side operations.
- UPDATE access only to approved synchronization metadata columns.

It does not receive direct INSERT, DELETE or TRUNCATE privileges for broker connections.

Lifecycle mutations are handled by RPC functions.

## 5.3 Privileged RPC execution

The four RPC functions:

- Are owned by `postgres`.
- Use `SECURITY DEFINER`.
- Use an empty search path.
- Have execution privileges revoked from PUBLIC, anon, authenticated and service_role initially.
- Grant execution only to `service_role`.

This makes the server-side service layer the only permitted caller through the application.

---

# 6. SERVER-SIDE AUTHENTICATION

New file:

```text
lib/server/auth/authenticateRequest.ts
```

Test file:

```text
lib/server/auth/authenticateRequest.test.ts
```

A reusable authentication helper was introduced.

It:

1. Requires a Bearer Authorization header.
2. Validates the Supabase environment configuration.
3. Creates a Supabase client using the anon key.
4. Disables persistent sessions and automatic token refresh.
5. Validates the access token using `supabase.auth.getUser()`.
6. Returns the authenticated user ID.
7. Maps invalid authentication to HTTP 401.
8. Maps upstream or authentication service failures to HTTP 503.
9. Returns HTTP 500 for missing or invalid server configuration.

The helper also enforces HTTPS for remote Supabase connections in production.

Plain HTTP is permitted only for approved local development hosts outside production.

The helper is marked:

```ts
import "server-only";
```

This prevents accidental client-side imports.

## 6.1 Server-only Supabase admin client

Canonical file:

```text
lib/server/supabaseAdmin.ts
```

Changes:

- Server-only marker added.
- Strict environment validation retained.
- Server-side Supabase admin client centralized.
- Old file `lib/supabaseAdmin.ts` removed.

The IBKR Flex API route was updated to import the canonical server-side client.

## 6.2 Vitest server-only mock

New file:

```text
tests/mocks/server-only.ts
```

Contents:

```ts
export {};
```

`vitest.config.mts` now aliases `server-only` to this test-only mock.

This permits server-only modules to be tested through Vitest without changing their production behavior.

---

# 7. BROKER CONNECTION API IMPLEMENTATION

Three main API operations were implemented.

## 7.1 POST — Create or Restore

File:

```text
app/api/broker-connections/route.ts
```

Endpoint:

```http
POST /api/broker-connections
```

Responsibilities:

- Authenticate user.
- Read request body with an 8 KB maximum.
- Validate JSON structure.
- Reject unexpected fields.
- Validate account alias.
- Validate Broker Account ID.
- Validate Flex Query ID.
- Validate Flex Token.
- Call create/restore service.
- Return broker connection UUID.
- Sanitize unexpected errors.

Allowed request fields:

```ts
[
  "accountAlias",
  "brokerAccountId",
  "flexQueryId",
  "flexToken",
]
```

Input validation:

| Field | Limit / requirement |
|---|---|
| Account alias | Required, maximum 100 characters |
| Broker Account ID | Required, maximum 128 characters |
| Flex Query ID | Numeric, 1–32 digits |
| Flex Token | Required, maximum 256 characters |
| Control characters | Rejected |

The Flex Query ID validation was tightened in this session.

Validation:

```ts
/^\d{1,32}$/
```

## 7.2 PATCH — Edit Broker Connection

File:

```text
app/api/broker-connections/[brokerId]/route.ts
```

Endpoint:

```http
PATCH /api/broker-connections/{brokerId}
```

Responsibilities:

- Authenticate user.
- Validate broker UUID.
- Read body with 8 KB limit.
- Reject malformed JSON.
- Reject unexpected fields.
- Validate alias.
- Validate numeric Flex Query ID.
- Validate optional Flex Token replacement.
- Call update RPC through the service layer.
- Return new connection version.

Allowed fields:

```ts
[
  "accountAlias",
  "flexQueryId",
  "flexToken",
]
```

The API does not permit:

```text
brokerAccountId
userId
connectionVersion
deletedAt
isActive
```

Flex Query ID validation:

```ts
/^\d{1,32}$/
```

Optional token replacement:

- An omitted token preserves the saved token.
- An empty token does not trigger replacement.
- A non-empty token is trimmed and passed to the update RPC.
- Invalid token types, control characters and lengths exceeding 256 characters are rejected.

## 7.3 DELETE — Archive Broker Connection

File:

```text
app/api/broker-connections/[brokerId]/route.ts
```

Endpoint:

```http
DELETE /api/broker-connections/{brokerId}
```

DELETE does not physically delete the record.

It calls:

```text
archive_broker_connection
```

Returns:

```json
{
  "success": true,
  "archived": true,
  "connectionVersion": 3
}
```

The connection is removed from the active list, but historical executions and trades remain.

## 7.4 GET — Retrieve Flex Token

File:

```text
app/api/broker-connections/[brokerId]/token/route.ts
```

Responsibilities:

- Authenticate user.
- Validate broker UUID.
- Query the exact connection owned by the authenticated user.
- Check that the connection is not archived.
- Select only the Flex Token.
- Never return the token through ordinary authenticated table reads.
- Use non-cacheable response headers.
- Sanitize database errors.

The API response is protected with cache-control headers.

Sensitive token values are not intentionally exposed in application logs.

---

# 8. TEST CONNECTION IMPLEMENTATION

Files:

```text
app/api/broker-connections/test/route.ts
app/api/broker-connections/test/route.test.ts
```

The Test Connection endpoint was hardened.

It supports testing IBKR credentials without saving replacement credentials.

## 8.1 Request protection

- Maximum request body: 8 KB.
- Streaming request reader.
- Actual byte counting.
- UTF-8 decoding with fatal error handling.
- JSON validation.
- Allowed-field validation.
- Broker UUID validation.
- Required account identity validation.
- Flex Query ID validation.
- Flex Token validation.
- Ownership validation.

Allowed fields:

```ts
[
  "brokerId",
  "brokerAccountId",
  "queryId",
  "flexToken",
]
```

## 8.2 Token behavior

Test Connection supports:

- Existing saved token when the connection is eligible.
- A supplied replacement token.
- Testing credentials for a new connection before saving.

Important:

A replacement token supplied for Test Connection is not saved automatically.

The user must explicitly save through Create or Update.

Inactive saved connections cannot retrieve their saved token through the saved-token testing path. A valid token must be supplied when testing an inactive, non-archived connection.

## 8.3 Account verification

Test Connection performs separate checks:

1. Flex Token authentication.
2. Flex Query validation.
3. Statement data retrieval.
4. Account identity verification.

Account verification depends on account identifiers being present in the returned rows.

A statement can be retrieved successfully while account identity remains unverified.

This behavior was observed during production testing.

---

# 9. IBKR SYNCHRONIZATION LIFECYCLE SAFEGUARDS

Modified files:

```text
lib/server/brokers/ibkr/fetchFlex.ts
lib/server/sync/replaceBrokerExecutionsAtomically.ts
lib/server/sync/syncBroker.ts
lib/server/sync/updateSyncStatus.ts
lib/server/sync/syncAllBrokers.ts
lib/server/sync/syncUserBrokers.ts
```

## 9.1 Typed broker connection snapshot

The previous loose `any` broker argument was replaced with a typed broker connection structure.

The synchronization process captures:

```ts
const brokerConnectionId = broker.id;
const userId = broker.user_id;
const connectionVersion = broker.connection_version;
const brokerAccountId = broker.broker_account_id;
```

This happens before the IBKR Flex request.

The captured values are treated as the immutable snapshot for that sync operation.

## 9.2 Why connection versioning matters

Consider this scenario:

```text
1. Sync starts using connection version 4.
2. Flex request is sent to IBKR.
3. User edits the Flex Token.
4. Database connection version becomes 5.
5. Old Flex request finishes.
6. Old sync tries to replace executions.
```

Without version validation, the old sync could overwrite data using outdated credentials.

Now the database RPC receives:

```text
p_broker_connection_id
p_connection_version
```

The database checks the current version before allowing replacement.

The old sync is rejected.

The same protection applies if an account is archived while a sync is in progress.

## 9.3 Atomic execution replacement

The updated replacement service validates:

- Non-empty executions.
- Non-empty user ID.
- Non-empty broker connection ID.
- Valid positive connection version.
- Non-empty broker account ID.
- Valid execution date array.

It serializes the normalized executions into the RPC payload.

Existing execution ID deduplication behavior is preserved.

The execution replacement operation is performed through:

```ts
replace_broker_executions_atomically
```

The application skips replacement when no executions are available.

This avoids sending an empty payload that could otherwise delete an existing execution window.

## 9.4 Synchronization status protection

File:

```text
lib/server/sync/updateSyncStatus.ts
```

The updated status function checks:

```text
broker connection ID
user ID
connection version
is_active = true
deleted_at IS NULL
```

Only the currently valid broker connection can receive a sync status update.

A stale sync cannot overwrite the status of a newer connection configuration.

Error messages saved to the status field are trimmed and limited to 500 characters.

The helper returns a boolean:

```text
true  = status updated
false = connection changed, archived or unavailable
```

## 9.5 Active broker loading

Both synchronization entry points now select explicit fields instead of:

```ts
.select("*")
```

They load only active, non-archived accounts.

`syncAllBrokers.ts`:

```ts
.eq("is_active", true)
.is("deleted_at", null)
```

`syncUserBrokers.ts`:

```ts
.eq("user_id", userId)
.eq("is_active", true)
.is("deleted_at", null)
```

This prevents archived connections from entering future synchronization runs.

## 9.6 Synchronization behavior with zero executions

When the IBKR statement contains zero executions:

```text
NO EXECUTIONS FOUND. SKIPPING SYNC.
```

The application returns:

```ts
{
  success: true,
  brokerAccountId,
  xmlLength,
  executionCount: 0,
}
```

The execution replacement RPC is not called.

Sync status is recorded as successful.

Important distinction:

A successful sync means the request and processing completed without an error. It does not automatically mean new executions were imported.

---

# 10. IBKR ERROR HANDLING AND SECURITY

Modified files:

```text
lib/server/brokers/ibkr/fetchFlexStatement.ts
lib/server/brokers/ibkr/fetchFlexStatement.test.ts
lib/server/brokers/ibkr/inspectFlexReport.ts
```

IBKR error handling was hardened.

Raw IBKR `ErrorMessage` content is no longer exposed directly to users through unknown error paths.

The existing IBKR diagnostic behavior was preserved while reducing sensitive error leakage.

The `fetchFlexStatement` test suite was updated to validate the sanitized behavior.

The broker connection service also maps known database errors into safe application messages.

Service error mapping:

| SQLSTATE | HTTP | User-facing behavior |
|---|---:|---|
| `23505` | 409 | Account already connected |
| `P0002` | 404 | Broker connection not found |
| `22023` | 400 | Invalid broker connection information |
| `22P02` | 400 | Invalid broker connection information |
| Other errors | 500 | Generic operation failure |

Raw Postgres messages were removed from the broker connection service error logs.

Create, Update and Archive API routes also use generic logs for unexpected failures.

---

# 11. BROKER CONNECTION SERVICE LAYER

New file:

```text
lib/server/brokers/brokerConnectionService.ts
```

The service provides three exported lifecycle operations:

```ts
createOrRestoreBrokerConnection()
updateBrokerConnection()
archiveBrokerConnection()
```

It also defines:

```ts
BrokerConnectionServiceError
```

Responsibilities:

- Centralize privileged RPC calls.
- Keep RPC parameter mapping out of API routes.
- Translate known database errors.
- Sanitize unknown database errors.
- Validate RPC return values.

Creation must return a non-empty UUID string.

Update and Archive must return a positive safe integer representing the connection version.

No direct broker connection INSERT, UPDATE or DELETE is used for lifecycle mutations in the service.

---

# 12. FRONTEND CHANGES

Modified files:

```text
components/settings/broker-sync/EditBrokerModal.tsx
components/settings/sections/BrokerSyncSettings.tsx
```

## 12.1 Edit Broker modal

The Edit modal was updated for the new lifecycle API.

The UI supports:

- Existing account information.
- Broker identity.
- Account alias.
- Broker Account ID display.
- Flex Query ID.
- Saved Flex Token handling.
- Optional token replacement.
- Test Connection.
- Save changes.
- Archive/delete account action.

Broker Account ID remains immutable during editing.

The saved token is retrieved through the server-side token endpoint rather than direct authenticated access to the sensitive database column.

## 12.2 Broker Sync settings

Broker Sync UI was connected to the new API routes.

The UI now supports:

- Loading broker connections.
- Adding a new connection.
- Testing credentials before saving.
- Editing an existing connection.
- Saving alias and credential changes.
- Archiving a connection.
- Refreshing active connection state.
- Filtering archived connections from the active list.

The two Supabase reads were inspected.

Both use explicit allowed columns:

```text
id
user_id
broker
account_alias
broker_account_id
flex_query_id
is_active
created_at
updated_at
last_sync_at
last_sync_status
last_sync_error
last_sync_execution_count
```

Neither requests:

```text
flex_token
```

Both include:

```ts
.is("deleted_at", null)
```

This is compatible with the migration's authenticated column permissions.

---

# 13. AUTOMATED TESTING

All automated tests were run successfully.

## 13.1 Focused CRUD route tests

New test files:

```text
app/api/broker-connections/route.test.ts

app/api/broker-connections/[brokerId]/route.test.ts

app/api/broker-connections/[brokerId]/token/route.test.ts
```

POST Create/Restore:

```text
18 tests passed
```

PATCH Edit and DELETE Archive:

```text
21 tests passed
```

Token retrieval:

```text
6 tests passed
```

Test Connection:

```text
19 tests passed
```

Authentication helper:

```text
15 tests passed
```

The PATCH/DELETE test suite covers:

- Authentication rejection.
- Invalid UUID.
- Malformed JSON.
- Oversized body.
- Unexpected request fields.
- Invalid Flex Query IDs.
- Flex Token type validation.
- Flex Token length validation.
- Control-character rejection.
- Successful alias update.
- Optional token replacement.
- Service error mapping.
- Generic internal error handling.
- Successful archive.
- Archive failure handling.

The POST suite covers:

- Authentication.
- JSON parsing.
- Request-size protection.
- Invalid body types.
- Unexpected fields.
- Missing required fields.
- Flex Query ID validation.
- Missing Flex Token.
- Successful creation/restoration.
- Duplicate service error mapping.
- Internal error sanitization.

## 13.2 Full test suite

Command:

```bash
npx vitest run
```

Final result:

```text
Test Files  17 passed (17)
Tests       178 passed (178)
```

No failing tests.

There was an expected stderr message during the token route database-error test:

```text
FLEX TOKEN DATABASE LOOKUP FAILED: XX000
```

This test deliberately exercises the database failure path. Only the database error code is logged, not the internal error message.

## 13.3 TypeScript

Command:

```bash
npx tsc --noEmit
```

Result:

```text
Passed
```

No TypeScript errors.

## 13.4 Production build

Command:

```bash
npm run build
```

Result:

```text
Passed
```

## 13.5 Git whitespace validation

Command:

```bash
git diff --check
```

Result:

```text
Passed
```

---

# 14. GIT COMMITS AND DEPLOYMENT

Two separate commits were created.

## Commit 1 — Broker Sync security and lifecycle

```text
342ec4d
Secure broker connection lifecycle and sync
```

Included:

- Broker connection API routes.
- CRUD route tests.
- Authentication helper.
- Broker connection service.
- IBKR synchronization updates.
- Database migration.
- Broker Sync UI.
- Server-only Supabase consolidation.
- Test configuration.
- `docs/notes.md`.

Commit output:

```text
29 files changed
5157 insertions(+)
920 deletions(-)
```

## Commit 2 — Dashboard and marketing updates

```text
9e4ffc1
Save dashboard and marketing updates
```

Included:

```text
app/dashboard/page.tsx
app/signup/page.tsx
components/marketing/HeroSection.tsx
components/marketing/MarketingHeader.tsx
```

The signup button remains disabled as intended.

These UI changes were intentionally committed separately from the Broker Sync security work.

## GitHub push

Command:

```bash
git push origin main
```

Result:

```text
c74593e..9e4ffc1  main -> main
```

Both commits were successfully pushed to:

```text
origin/main
```

## Vercel deployment

The deployment completed successfully.

The production application was updated with commit:

```text
9e4ffc1
```

## Final repository status

Command:

```bash
git status --short
```

Result:

```text
(empty)
```

Working tree was clean after both commits.

No unrelated changes remained uncommitted.

---

# 15. PRODUCTION DEPLOYMENT SEQUENCE

The deployment was completed in this order:

1. Completed code implementation.
2. Reviewed the migration.
3. Ran the full automated test suite.
4. Ran TypeScript validation.
5. Ran production build.
6. Reviewed staged files.
7. Committed Broker Sync lifecycle changes.
8. Committed dashboard and marketing updates.
9. Verified Supabase migration status.
10. Applied the pending database migration.
11. Pushed both Git commits.
12. Confirmed successful Vercel deployment.
13. Started production smoke testing through localhost.

Supabase migration command:

```bash
npx supabase db push --linked
```

Git push:

```bash
git push origin main
```

The migration was successfully applied before deploying the new application.

Broker synchronization was kept paused during the database/application transition.

---

# 16. PRODUCTION SMOKE TESTING

Testing was performed against the actual production Supabase database through the local development application.

This is important: these were real production database operations, not isolated mock tests.

## TEST 1 — Existing broker connections load

Result:

```text
PASSED
```

Existing IBKR accounts appeared in Broker Sync.

## TEST 2 — Manual synchronization

Manual sync completed successfully at the API and Flex request level.

Terminal logs:

```text
SYNCING BROKER: Margin Account
IBKR ACCOUNT: U18458305
FLEX QUERY: 1523205
XML RECEIVED: 1145 bytes
NO EXECUTIONS FOUND. SKIPPING SYNC.
SYNC STATUS UPDATED: success
```

Second account:

```text
SYNCING BROKER: TFSA Account
IBKR ACCOUNT: U24697147
FLEX QUERY: 1515767
XML RECEIVED: 1145 bytes
NO EXECUTIONS FOUND. SKIPPING SYNC.
SYNC STATUS UPDATED: success
```

Third account:

```text
SYNCING BROKER: New Margin account
IBKR ACCOUNT: U27682445
FLEX QUERY: 1600088
XML RECEIVED: 1226 bytes
NO EXECUTIONS FOUND. SKIPPING SYNC.
SYNC STATUS UPDATED: success
```

The full endpoint returned:

```text
POST /api/sync-all-brokers 200
```

Result:

```text
SYNC REQUESTS COMPLETED SUCCESSFULLY
```

Important qualification:

All three IBKR statements returned zero executions.

Therefore:

- The Flex request completed.
- XML data was received.
- Parsing completed.
- Empty replacement was skipped.
- Sync status was updated to success.
- No new executions were imported.
- The atomic execution replacement operation was not exercised with a non-empty production payload during this test.

This test confirms successful communication and the zero-execution safeguard. It does not independently prove that a non-empty execution replacement works against production data.

## TEST 3 — IBKR Test Connection

Tested existing IBKR credentials through the Edit modal.

Result displayed:

```text
Flex Token
Passed
```

```text
Flex Query
Passed
```

```text
Data Retrieval
Passed
```

```text
Account Verification
Not Verified
```

Reason:

```text
No account IDs were present in the returned rows.
The report may contain no activity.
```

Final message:

```text
IBKR Flex connection test completed successfully.
```

Interpretation:

- Flex Token authentication worked.
- Flex Query validation worked.
- Statement retrieval worked.
- Independent account identity verification was not possible using the returned data.

This is not an authentication failure.

## TEST 4 — Edit modal data loading

Result:

```text
PASSED
```

Existing account information populated correctly.

The saved token retrieval behavior worked through the new server-side token endpoint.

## TEST 5 — Rename broker account

Used Margin Account as the test account.

Changed alias:

```text
Margin Account
```

To:

```text
Margin Account Test
```

Saved successfully.

Verified the name persisted after refreshing Settings.

Result:

```text
PASSED
```

## TEST 6 — Restore original alias

Changed:

```text
Margin Account Test
```

Back to:

```text
Margin Account
```

Saved successfully.

Result:

```text
PASSED
```

The account alias was restored.

## TEST 7 — Archive broker connection

An account was archived.

Verified:

- The account disappeared from the active Broker Sync list.
- It was no longer displayed as an active broker connection.

Result:

```text
PASSED
```

## TEST 8 — Historical data preservation

The TFSA account was subsequently archived.

Verified that existing TFSA trades remained visible in:

```text
Dashboard
Trade History
```

Result:

```text
PASSED
```

Historical trading records were not removed by archiving the connection.

This was a UI-level preservation check. No separate database row-count or numeric reconciliation of commissions and P&L was performed during this smoke test.

## TEST 9 — Restore archived TFSA account

The same TFSA Broker Account ID was entered again.

Before saving:

- Test Connection was executed.
- The Flex connection test succeeded.

Then the broker information was saved.

Verified:

- TFSA appeared in the active Broker Sync list.
- The connection remained visible after refreshing Settings.
- Historical TFSA trades remained available.
- No duplicate active connection appeared.

Result:

```text
PASSED
```

The restoration flow worked as intended.

The database RPC is designed to restore the original record and retain its UUID. However, the UUID itself was not independently compared before and after restoration during the UI smoke test.

## TEST 10 — Duplicate account protection

Attempted to add the same TFSA account while it was already active.

Backend response:

```text
This broker account is already connected.
```

The request was correctly rejected.

Result:

```text
BACKEND PROTECTION PASSED
```

No second active account was created.

However, the current UI presentation is not ideal.

Observed:

```text
Console Error
This broker account is already connected.
```

This is a frontend notification/presentation issue, not a duplicate account protection failure.

---

# 17. CURRENT KNOWN ISSUES AND DEFERRED WORK

## 17.1 Duplicate account error presentation

Current behavior:

When the user attempts to add an already-connected broker account, the backend returns the correct HTTP 409 conflict response.

The current UI displays the error inline/on the card and produces an undesirable console-style error presentation.

Desired future behavior:

Replace this presentation with a popup/toast notification.

Preferred user-facing message:

```text
This broker account is already connected.
```

Requirements for future implementation:

- Use a proper notification component.
- Avoid displaying API errors as raw console-style messages inside the page.
- Preserve backend HTTP 409 behavior.
- Handle duplicate account errors separately from generic failures.
- Use the same notification system consistently for relevant validation and operation errors.

**Status: DEFERRED. Do not change backend duplicate protection.**

## 17.2 Account Verification

Test Connection currently reports:

```text
Account Verification: Not Verified
```

when IBKR returns no account IDs in the response rows.

The Flex Token, Flex Query and Data Retrieval stages passed.

Future investigation should distinguish:

- Empty reports with no trading activity.
- Reports containing account IDs but no executions.
- Invalid account identifiers.
- Genuine account mismatch.

Do not automatically classify every empty report as invalid credentials.

## 17.3 Non-empty execution replacement

The production sync performed during this session returned zero executions for all three IBKR accounts.

Therefore, the following production behavior still deserves a controlled verification with a statement containing actual executions:

- Atomic deletion of the requested execution window.
- Insertion of normalized replacement executions.
- Duplicate execution handling.
- Manual execution preservation.
- Correct commissions and P&L after replacement.

The database function and application implementation are in place, and automated tests passed. A non-empty production replacement was not demonstrated in this session.

## 17.4 Archive/restore identity verification

The TFSA restoration behaved correctly at the UI level and historical data remained available.

A future database-level verification could compare:

```text
broker_connections.id
```

before archive and after restoration.

Expected behavior:

```text
Same UUID
```

This would independently verify same-row restoration.

## 17.5 Additional lifecycle concurrency testing

The versioning and row-locking implementation protects against stale synchronization after edits and archives.

A dedicated concurrency test should eventually verify:

- Sync begins with version N.
- Edit changes the version to N+1.
- Old sync attempts execution replacement.
- Database rejects old version.
- Historical execution state remains consistent.

Also consider testing simultaneous duplicate Add attempts.

---

# 18. FILES IMPLEMENTED OR MODIFIED

## API routes

```text
app/api/broker-connections/route.ts
app/api/broker-connections/route.test.ts

app/api/broker-connections/[brokerId]/route.ts
app/api/broker-connections/[brokerId]/route.test.ts

app/api/broker-connections/[brokerId]/token/route.ts
app/api/broker-connections/[brokerId]/token/route.test.ts

app/api/broker-connections/test/route.ts
app/api/broker-connections/test/route.test.ts
```

## IBKR API integration

```text
app/api/ibkr/flex/route.ts
```

## Settings UI

```text
components/settings/broker-sync/EditBrokerModal.tsx

components/settings/sections/BrokerSyncSettings.tsx
```

## Server authentication

```text
lib/server/auth/authenticateRequest.ts

lib/server/auth/authenticateRequest.test.ts
```

## Broker connection service

```text
lib/server/brokers/brokerConnectionService.ts
```

## IBKR Flex processing

```text
lib/server/brokers/ibkr/fetchFlex.ts

lib/server/brokers/ibkr/fetchFlexStatement.ts

lib/server/brokers/ibkr/fetchFlexStatement.test.ts

lib/server/brokers/ibkr/inspectFlexReport.ts
```

## Supabase administration

```text
lib/server/supabaseAdmin.ts
```

Removed:

```text
lib/supabaseAdmin.ts
```

## Synchronization

```text
lib/server/sync/replaceBrokerExecutionsAtomically.ts

lib/server/sync/syncAllBrokers.ts

lib/server/sync/syncBroker.ts

lib/server/sync/syncUserBrokers.ts

lib/server/sync/updateSyncStatus.ts
```

## Database migration

```text
supabase/migrations/20261228001130_broker_connection_lifecycle_crud.sql
```

## Test infrastructure

```text
tests/mocks/server-only.ts

vitest.config.mts
```

## Documentation

```text
docs/notes.md
```

---

# 19. CURRENT PRODUCTION STATE

Deployment:

```text
SUCCESSFUL
```

Database migration:

```text
APPLIED
```

GitHub:

```text
PUSHED TO origin/main
```

Vercel:

```text
DEPLOYMENT READY
```

Local repository:

```text
CLEAN
```

Latest commits:

```text
9e4ffc1 Save dashboard and marketing updates

342ec4d Secure broker connection lifecycle and sync
```

Automated verification:

```text
178 / 178 tests passed

TypeScript passed

Production build passed

Git diff check passed
```

Production smoke testing:

```text
Existing broker loading       PASSED
IBKR Test Connection           PASSED WITH VERIFICATION CAVEAT
Edit modal data loading        PASSED
Rename account                 PASSED
Save and persist changes       PASSED
Restore original alias         PASSED
Archive connection             PASSED
Historical data preservation   PASSED
Restore archived TFSA          PASSED
Duplicate account protection   PASSED
```

The duplicate error popup remains deferred.

---

# 20. FINAL BACKLOG — NEXT DEVELOPMENT TASKS

Prioritize these tasks in this order.

## PRIORITY 1 — Duplicate account notification UX

Replace the current inline/card conflict error with the application's proper popup/toast notification.

Backend behavior remains unchanged.

## PRIORITY 2 — Account Verification refinement

Investigate how IBKR reports account identity when:

- The report has no executions.
- The report contains account IDs.
- The report is otherwise valid but empty.

Avoid false account verification failures.

## PRIORITY 3 — Non-empty execution replacement verification

Use a controlled statement containing genuine executions.

Validate the atomic replacement operation and verify:

- Execution count.
- No duplicate executions.
- Correct commissions.
- Correct P&L.
- Manual trades preserved.
- Historical executions not unexpectedly deleted.

## PRIORITY 4 — Same UUID restore verification

Verify that archiving and restoring an existing broker account retains the original `broker_connections.id`.

## PRIORITY 5 — Concurrency and stale sync tests

Add a controlled test for connection edits and archives occurring while a Flex request is in progress.

Confirm that stale versions cannot replace executions or overwrite newer synchronization status.

## PRIORITY 6 — Isolated development database

The local development environment currently uses the production Supabase project.

Create a separate staging Supabase project for future destructive lifecycle tests, concurrency testing and execution replacement tests.

---

# 21. IMPORTANT DEVELOPMENT RULES GOING FORWARD

1. `public.broker_connections` is the canonical source for broker connection lifecycle state.
2. Never use direct authenticated INSERT, UPDATE or DELETE for lifecycle mutations.
3. All lifecycle changes must go through the privileged RPC service.
4. Never expose Flex Tokens through ordinary authenticated database reads.
5. Never change Broker Account ID through Edit.
6. Never hard-delete broker connections when the intended operation is Archive.
7. Historical executions and manual trades must remain protected.
8. Every connection configuration or lifecycle change must increment `connection_version`.
9. Every execution replacement must validate the broker connection ID and captured version.
10. Archived connections must never enter active synchronization.
11. Empty execution payloads must never be allowed to delete historical execution windows.
12. Preserve the existing manual execution exclusion behavior.
13. Preserve all unrelated user changes during Git operations.
14. Always include `docs/notes.md` when staging relevant project changes unless explicitly instructed otherwise.
15. Keep Settings modules separated into their own files.
16. Preserve existing premium dark-theme UI standards and component styling conventions.
17. Do not introduce speculative fixes. Diagnose actual behavior before changing code.
18. Run targeted tests first, followed by the full suite, TypeScript and production build.
19. Do not apply database migrations without reviewing their compatibility with the current application and permissions.
20. Do not perform destructive production tests with real broker accounts without understanding the effect on active synchronization and account state.

---

# 22. FINAL PROJECT CHECKPOINT

The Broker Sync security and lifecycle implementation is complete and deployed.

The most important architectural improvements are:

- Server-side authentication.
- Server-only credential handling.
- Privileged RPC lifecycle mutations.
- Soft archive and same-record restoration.
- Database-level duplicate account protection.
- Immutable broker account identity.
- Connection versioning.
- Stale synchronization prevention.
- Atomic execution replacement safeguards.
- Historical trading data preservation.
- Restricted database permissions.
- Sanitized error handling.

The production smoke tests confirmed the core connection lifecycle works.

The remaining work is refinement and deeper verification, not a redesign of the Broker Sync architecture.

**NEXT SESSION STARTING POINT:**

Begin with the duplicate account error notification UX.

Do not reopen the completed database migration or rebuild the Broker Sync lifecycle unless a specific defect is identified.

Continue from the current deployed baseline:

```text
Git commit: 9e4ffc1
Branch: main
Supabase migration: 20261228001130
Production deployment: SUCCESSFUL
Full automated tests: 178/178 PASSED
```

**END OF CHECKPOINT**


---

# ADDENDUM — IBKR FLEX TOKEN VALIDITY, DATABASE PERSISTENCE & PRODUCTION TESTING

**Checkpoint:** December 28, 2026
**Project:** Elite X Trading Journal
**Module:** Settings → Broker Sync → Interactive Brokers
**Status:** DATABASE MIGRATION DEPLOYED — DATE PERSISTENCE VERIFIED — APPLICATION DEPLOYMENT PENDING
**Git branch:** `main`

---

# 1. SESSION OBJECTIVE

This session extended the existing Broker Sync lifecycle implementation to support recording the activation and expiration timestamps of IBKR Flex Web Service tokens.

The objective was to:

1. Persist the token activation timestamp.
2. Persist the token expiration timestamp.
3. Display both timestamps in the Edit Broker modal.
4. Allow users to edit validity dates without replacing their token.
5. Require both validity dates when creating/restoring a connection or replacing a token.
6. Preserve existing validity dates during ordinary account edits.
7. Prevent date-only edits from incrementing `connection_version`.
8. Protect validity-date updates from stale concurrent edits.
9. Keep the Flex Token inaccessible through ordinary authenticated database reads.
10. Prepare the UI for future validity countdown and token verification functionality.

The database migration was successfully applied to production, and date-only persistence was tested against the production database through the local application.

---

# 2. DATABASE MIGRATION — TOKEN VALIDITY

New migration:

```text
supabase/migrations/20261228001131_broker_connection_token_validity.sql
```

Migration name:

```text
20261228001131_broker_connection_token_validity
```

Status:

**SUCCESSFULLY APPLIED TO PRODUCTION SUPABASE.**

Command:

```bash
npx supabase db push --linked
```

Output:

```text
Applying migration 20261228001131_broker_connection_token_validity.sql...
Finished supabase db push.
```

Remote migration history was subsequently checked using:

```bash
npx supabase migration list --linked
```

Both Local and Remote showed:

```text
20261228001131
```

The previous migration also remains synchronized:

```text
20261228001130
```

No pending migration remained after deployment.

## 2.1 New database columns

Added to:

```sql
public.broker_connections
```

Columns:

```sql
flex_token_activated_at timestamptz,
flex_token_expires_at timestamptz
```

Both columns are nullable to preserve compatibility with existing broker connections that have not yet had validity dates recorded.

## 2.2 Validity constraint

Added:

```sql
CHECK (
    (
        flex_token_activated_at IS NULL
        AND flex_token_expires_at IS NULL
    )
    OR
    (
        flex_token_activated_at IS NOT NULL
        AND flex_token_expires_at IS NOT NULL
        AND flex_token_expires_at > flex_token_activated_at
    )
)
```

This guarantees:

- Both dates must be NULL together or populated together.
- Expiration must be later than activation.
- Invalid date combinations cannot be stored.

## 2.3 Column permissions

Authenticated users can SELECT the two new validity columns.

They cannot directly INSERT or UPDATE these columns.

The service role also cannot directly write these columns.

All changes are performed through the privileged validity-aware RPC functions.

The Flex Token remains excluded from ordinary authenticated database reads.

---

# 3. DATABASE RPC CHANGES

The migration introduced validity-aware overloads for the existing lifecycle RPC functions.

The original lifecycle implementation remains in place, but application calls must now use the new overloads.

## 3.1 Create or Restore — 8-argument overload

New signature:

```text
create_or_restore_broker_connection(
    uuid,
    text,
    text,
    text,
    text,
    text,
    timestamptz,
    timestamptz
)
```

New arguments:

```text
p_flex_token_activated_at
p_flex_token_expires_at
```

Responsibilities:

- Require both timestamps.
- Validate expiration is later than activation.
- Call the existing create/restore implementation.
- Save both validity timestamps in the same transaction.
- Roll back the complete operation if validity persistence fails.

The existing six-argument implementation is still used internally by the wrapper but is no longer directly executable by `service_role`.

## 3.2 Update — 11-argument overload

New signature:

```text
update_broker_connection(
    uuid,
    uuid,
    text,
    text,
    boolean,
    text,
    timestamptz,
    timestamptz,
    boolean,
    timestamptz,
    timestamptz
)
```

Additional arguments:

```text
p_expected_flex_token_activated_at
p_expected_flex_token_expires_at
p_update_token_validity
p_flex_token_activated_at
p_flex_token_expires_at
```

Responsibilities:

- Preserve existing alias and Query ID update behavior.
- Preserve the existing optional token replacement behavior.
- Preserve dates when validity is not being updated.
- Require new validity dates when replacing a Flex Token.
- Validate new date pairs.
- Lock the broker connection row before validity comparison.
- Compare expected dates against the currently stored dates.
- Reject stale validity edits.
- Apply configuration and validity changes atomically.
- Preserve existing `connection_version` increment behavior for configuration updates.

The expected-date comparison uses:

```sql
IS DISTINCT FROM
```

Stale validity updates raise:

```text
P0001
```

The application maps this to HTTP 409:

```text
Broker connection has changed. Refresh and try again.
```

## 3.3 Date-only update RPC

New function:

```text
update_broker_connection_token_validity
```

Signature:

```text
update_broker_connection_token_validity(
    uuid,
    uuid,
    timestamptz,
    timestamptz,
    timestamptz,
    timestamptz
)
```

Arguments:

```text
p_user_id
p_broker_connection_id
p_expected_flex_token_activated_at
p_expected_flex_token_expires_at
p_flex_token_activated_at
p_flex_token_expires_at
```

This RPC is specifically designed for validity-date-only updates.

It:

1. Locks the active broker connection row.
2. Checks user ownership.
3. Rejects archived or missing connections.
4. Compares the original dates against the database values.
5. Rejects stale edits.
6. Validates the proposed date pair.
7. Updates only the validity timestamps and `updated_at`.
8. Returns TRUE on success.

**Important architectural decision:**

Date-only changes do not increment:

```text
connection_version
```

They do not modify:

- Flex Token.
- Flex Query ID.
- Account alias.
- Broker identity.
- Synchronization metadata.
- Connection lifecycle state.

This is intentional because token validity metadata does not change the broker connection configuration or invalidate an in-progress synchronization snapshot.

## 3.4 RPC security

All new wrappers:

- Are owned by `postgres`.
- Use `SECURITY DEFINER`.
- Use an empty search path.
- Have execution revoked from PUBLIC, anon, authenticated and service_role initially.
- Grant execution only to `service_role`.

Direct service-role execution of the old six-argument Create/Restore and Update overloads is revoked.

**Important deployment dependency:** The application must use the new 8-argument Create/Restore and 11-argument Update RPCs. The old application code must not remain deployed after these permission changes.

---

# 4. SERVER-SIDE IMPLEMENTATION

Modified:

```text
lib/server/brokers/brokerConnectionService.ts
```

New service input types:

```ts
interface TokenValidityInput {
  flexTokenActivatedAt: string | null;
  flexTokenExpiresAt: string | null;
}
```

```ts
interface TokenValidityUpdateInput
  extends TokenValidityInput {
  expectedFlexTokenActivatedAt: string | null;
  expectedFlexTokenExpiresAt: string | null;
}
```

The service now supports validity timestamps in:

- Create/Restore.
- Regular Edit.
- Date-only update.

RPC argument mapping was updated to match the new SQL signatures.

The service also maps:

```text
P0001 → HTTP 409
```

This prevents stale edits from silently overwriting newer validity information.

---

# 5. API ROUTE CHANGES

## 5.1 Create/Restore

Modified:

```text
app/api/broker-connections/route.ts
```

The POST route now accepts:

```text
flexTokenActivatedAt
flexTokenExpiresAt
```

Both timestamps are required for a new or restored token.

The route validates:

- Both values are present.
- Both are valid timestamps.
- Both use canonical UTC ISO timestamp formatting.
- Expiration is later than activation.
- Unexpected fields are rejected.

The route passes both dates to the new 8-argument service operation.

## 5.2 Regular Edit

Modified:

```text
app/api/broker-connections/[brokerId]/route.ts
```

PATCH now supports validity-aware editing.

New request fields include:

```text
updateTokenValidity
flexTokenActivatedAt
flexTokenExpiresAt
expectedFlexTokenActivatedAt
expectedFlexTokenExpiresAt
```

Behavior:

- An ordinary alias or Query ID edit does not overwrite validity dates.
- Token replacement requires new activation and expiration dates.
- A validity update requires the expected original timestamps.
- Expected and proposed date pairs are validated independently.
- Stale updates return HTTP 409.
- Existing token replacement behavior remains explicit.

## 5.3 Dedicated date-only API

New files:

```text
app/api/broker-connections/[brokerId]/token-validity/route.ts

app/api/broker-connections/[brokerId]/token-validity/route.test.ts
```

Endpoint:

```http
PATCH /api/broker-connections/{brokerId}/token-validity
```

The endpoint:

- Authenticates the user.
- Validates the broker UUID.
- Uses an 8 KB request-body limit.
- Rejects malformed JSON and unexpected fields.
- Requires expected and proposed validity timestamps.
- Validates canonical UTC timestamps.
- Validates both date pairs.
- Calls the dedicated date-only service operation.
- Maps stale updates to HTTP 409.
- Returns sanitized errors.

This keeps date-only updates separate from configuration edits.

---

# 6. TIMESTAMP HANDLING AND TIME ZONES

The UI uses:

```text
datetime-local
```

with:

```text
step = 1
```

The user enters dates in browser local time.

The application converts the selected local datetime to canonical UTC using:

```ts
new Date(value).toISOString()
```

The database stores:

```text
timestamptz
```

The UI converts stored timestamps back to local time for display.

This was verified using the production database and the Edit Broker modal.

**Canonical rule:**

- Browser input: Local time.
- API/service representation: UTC ISO timestamp.
- Database storage: `timestamptz`.
- User display: Browser local time.

Do not derive an expiration date from activation or assume an activation period. Both dates must come from the IBKR information supplied by the user.

---

# 7. FRONTEND IMPLEMENTATION

Modified:

```text
components/settings/broker-sync/EditBrokerModal.tsx

components/settings/sections/BrokerSyncSettings.tsx
```

The Flex Web Service Credentials section now includes:

- Flex Token.
- Update Token action.
- Activation Date.
- Expiration Date.
- Validity Remaining.
- Token Status.

The date inputs support seconds.

The modal validates:

- Both dates must be populated together.
- Expiration must be later than activation.
- Token replacement requires both dates.
- Cancelling token replacement preserves the existing validity dates.

The Broker Sync parent component now:

- Loads both validity fields.
- Populates them when editing an existing account.
- Sends validity data when adding a connection.
- Sends expected original dates for date-only edits.
- Sends expected original dates for regular Edit validity updates.
- Updates local state after successful saves.
- Preserves existing dates when validity is not being updated.

A no-op Save guard was also added.

If the user opens Edit and makes no changes, the modal closes without calling the update RPC. This prevents unnecessary `connection_version` increments.

---

# 8. PRODUCTION DEPLOYMENT

Production Supabase project:

```text
vybvulhekvirefnujijh
```

The new migration was applied successfully:

```text
20261228001131_broker_connection_token_validity
```

Migration verification:

```bash
npx supabase migration list --linked
```

Result:

```text
Local            | Remote
-----------------|-----------------
20261228001130   | 20261228001130
20261228001131   | 20261228001131
```

The migration is confirmed in production.

## 8.1 Local PostgreSQL validation limitation

The following command was attempted:

```bash
npx supabase status
```

Result:

```text
failed to inspect container health:
docker: command not found
podman also not found
```

Docker Desktop and Podman are not installed.

Therefore:

- The SQL migration was statically reviewed.
- Supabase successfully applied the migration remotely.
- The remote migration history was confirmed.
- A separate disposable local PostgreSQL execution test was not performed.

Do not claim that local database runtime validation was completed.

**Important environment rule:** `.env.local` points to the production Supabase project. The localhost application therefore performs real production database operations. Do not assume localhost means an isolated database.

---

# 9. AUTOMATED VALIDATION

The following complete validation command was executed successfully:

```bash
npx tsc --noEmit &&
npx vitest run &&
npm run build &&
git diff --check
```

Final results:

```text
Test Files  18 passed (18)
Tests       203 passed (203)
```

Specific new route coverage:

```text
POST /api/broker-connections
18 tests passed

PATCH /api/broker-connections/[brokerId]
23 tests passed

PATCH /api/broker-connections/[brokerId]/token-validity
23 tests passed
```

Other existing tests also passed.

TypeScript:

```text
npx tsc --noEmit
PASSED
```

Production build:

```text
npm run build
PASSED
```

The build includes the new route:

```text
/api/broker-connections/[brokerId]/token-validity
```

Whitespace validation:

```text
git diff --check
PASSED
```

One expected test log appeared:

```text
FLEX TOKEN DATABASE LOOKUP FAILED: XX000
```

This is generated by a test deliberately verifying that database errors are not exposed to clients. The test passed.

---

# 10. PRODUCTION DATABASE SMOKE TESTING

The new functionality was tested through the local development application connected to the production Supabase database.

## 10.1 Initial account state

The initial query showed four active IBKR connections.

All four had NULL validity timestamps.

```text
Margin Account
TFSA Account
ibkr
new margin
```

## 10.2 TFSA date-only persistence

The TFSA account was updated first.

The user entered the activation and expiration dates without replacing the Flex Token or changing the account configuration.

Database result:

```text
Account: TFSA Account

flex_token_activated_at:
2026-12-22 23:01:16+00

flex_token_expires_at:
2027-12-23 23:00:41+00

connection_version:
3
```

Verified:

- Activation timestamp persisted.
- Expiration timestamp persisted.
- Dates were stored in UTC.
- Connection version remained 3.
- Other broker accounts remained unchanged.

The UI screenshot also showed the timestamps converted to browser local time.

## 10.3 Margin Account date-only persistence

The Margin Account was subsequently updated.

Database result:

```text
Account: Margin Account

flex_token_activated_at:
2026-12-22 23:01:30+00

flex_token_expires_at:
2027-12-23 23:00:42+00

connection_version:
1
```

Verified:

- Activation timestamp persisted.
- Expiration timestamp persisted.
- Dates were stored in UTC.
- Connection version remained 1.
- TFSA dates remained unchanged.
- Other broker accounts remained unchanged.

## 10.4 Final account validity state

| Account | Activation | Expiration | Connection version |
|---|---|---|---:|
| Margin Account | Saved | Saved | 1 |
| TFSA Account | Saved | Saved | 3 |
| ibkr | NULL | NULL | 1 |
| new margin | NULL | NULL | 1 |

**Result: DATE-ONLY PERSISTENCE PASSED FOR BOTH TEST ACCOUNTS.**

The test confirms that validity metadata can be changed independently without incrementing the connection version or affecting other broker connections.

No live Flex Token replacement was performed during this smoke test.

---

# 11. CURRENT UI BEHAVIOR — DEFERRED FUNCTIONALITY

The current credentials section displays:

```text
Validity Remaining: Unknown

Token Status: Not Verified
```

Both are currently placeholders.

The date persistence work is complete, but these two behaviors have not yet been implemented.

## 11.1 Validity Remaining — NEXT TASK

This should be dynamically calculated from:

```text
flex_token_expires_at
```

It should not be stored as a separate database value.

Proposed behavior:

| Condition | Display |
|---|---|
| More than 30 days remaining | Number of days remaining |
| 30 days or fewer | Expiring soon |
| Expiration date passed | Expired |
| No expiration timestamp | Unknown |

The calculation must use the current time and the stored expiration timestamp.

It must not depend on a manually refreshed database value.

Potential future refinement:

- Use a clear warning treatment for soon-to-expire credentials.
- Use an expired state for past expiration dates.
- Avoid showing misleading countdown values when dates are missing.

## 11.2 Token Status — NEXT TASK

Token Status must represent actual IBKR verification, not simply whether the recorded validity dates are populated.

A token with valid dates is not automatically a verified token.

Proposed status behavior:

| Status | Meaning |
|---|---|
| Not Verified | No successful verification recorded |
| Verified | IBKR accepted the credentials during verification |
| Verification Failed | IBKR explicitly rejected the credentials |
| Expired | Recorded expiration date has passed |

Important design distinction:

- Validity Remaining is calculated from the expiration timestamp.
- Token Status must reflect actual credential verification.

A temporary IBKR outage or network error must not automatically be classified as an invalid token.

A future implementation should consider storing the last successful verification timestamp and the last verification result.

**No verification-status columns were added in this migration.**

No automatic token verification or notification system was implemented.

---

# 12. UI REFINEMENT — DEFERRED

The Flex Web Service Credentials section was reviewed in the screenshot captured during this session.

A small UI refinement is still required.

The exact visual adjustment has not yet been finalized.

Next session:

- Revisit the credentials section.
- Review spacing, alignment and presentation.
- Make the requested small UI change.
- Preserve the existing premium dark-theme design.
- Keep component styling consistent with the Settings redesign.

Do not redesign the whole Settings page or change unrelated Broker Sync functionality.

---

# 13. GIT AND APPLICATION DEPLOYMENT STATUS

The following files were modified:

```text
app/api/broker-connections/[brokerId]/route.test.ts

app/api/broker-connections/[brokerId]/route.ts

app/api/broker-connections/route.test.ts

app/api/broker-connections/route.ts

components/settings/broker-sync/EditBrokerModal.tsx

components/settings/sections/BrokerSyncSettings.tsx

lib/server/brokers/brokerConnectionService.ts
```

New files:

```text
app/api/broker-connections/[brokerId]/token-validity/route.ts

app/api/broker-connections/[brokerId]/token-validity/route.test.ts
```

New migration:

```text
supabase/migrations/20261228001131_broker_connection_token_validity.sql
```

Last reported Git status:

```text
M  app/api/broker-connections/[brokerId]/route.test.ts
M  app/api/broker-connections/[brokerId]/route.ts
M  app/api/broker-connections/route.test.ts
M  app/api/broker-connections/route.ts
M  components/settings/broker-sync/EditBrokerModal.tsx
M  components/settings/sections/BrokerSyncSettings.tsx
M  lib/server/brokers/brokerConnectionService.ts
A  supabase/migrations/20261228001131_broker_connection_token_validity.sql
?? app/api/broker-connections/[brokerId]/token-validity/route.test.ts
?? app/api/broker-connections/[brokerId]/token-validity/route.ts
```

`git diff --check` passed.

At the end of the session:

- The database migration was applied to production.
- Application code changes had not yet been committed.
- Application code changes had not yet been pushed to GitHub.
- A new Vercel deployment containing these application changes had not yet been confirmed.

**CRITICAL DEPLOYMENT COMPATIBILITY ISSUE:**

The new migration revokes `service_role` execution on the legacy six-argument Create/Restore and Update RPCs.

The previously deployed application uses the old lifecycle service implementation.

The updated local application now calls the new validity-aware RPC overloads.

Therefore, the old deployed Vercel application may fail on broker Add, Edit, and Restore operations until the updated application code is deployed.

This is a deployment dependency introduced by the migration and must be resolved first in the next session.

Do not assume the successful local UI smoke tests mean the updated UI/API code is already running on Vercel.

---

# 14. NEXT SESSION — PRIORITIZED TASKS

## PRIORITY 1 — Deploy the updated application code safely

Before relying on production Broker Sync:

1. Review the complete current Git diff.
2. Ensure the new migration is included in the intended commit.
3. Include `docs/notes.md` when staging.
4. Confirm the updated service calls match the deployed SQL RPC signatures.
5. Run TypeScript, full Vitest suite, production build and `git diff --check`.
6. Commit and push the application changes.
7. Verify Vercel deployment.
8. Test production Add/Edit behavior after deployment.

Do not apply migration `20261228001131` again. It is already applied.

## PRIORITY 2 — Implement Validity Remaining

Implement the dynamic expiration countdown.

Use the existing persisted expiration timestamp.

Do not introduce unnecessary database fields.

## PRIORITY 3 — Implement Token Status

Design and implement actual IBKR credential verification status.

Keep it separate from date validity.

Do not mark tokens Verified just because their dates are valid.

Consider recording last verification time and result.

Handle temporary service failures separately from definitive credential rejection.

## PRIORITY 4 — Small credentials UI refinement

Review the screenshot and complete the outstanding visual adjustment.

Preserve the premium dark theme and current component structure.

## PRIORITY 5 — Final verification

After implementation:

```bash
npx tsc --noEmit
npx vitest run
npm run build
git diff --check
```

Then perform production smoke testing for:

- Persisted activation and expiration dates.
- Date-only updates.
- Unchanged `connection_version`.
- Ordinary alias and Query ID edits preserving dates.
- Flex Token replacement requiring both dates.
- Validity Remaining calculation.
- Token Status behavior.
- Browser local-time display.
- UTC database storage.

---

# 15. DEVELOPMENT RULES AND ARCHITECTURAL DECISIONS

1. `public.broker_connections` remains the canonical source for broker connection configuration and validity timestamps.
2. Never write validity columns directly from authenticated clients.
3. Use the privileged RPC service for lifecycle and validity mutations.
4. Keep the Flex Token out of ordinary authenticated database reads.
5. Do not derive token expiration from activation.
6. Both activation and expiration must be supplied together.
7. Expiration must be later than activation.
8. Date-only changes must not increment `connection_version`.
9. Ordinary account edits must preserve existing validity dates.
10. Token replacement requires both new validity dates.
11. Use expected timestamps to reject stale concurrent validity updates.
12. Convert browser local input to UTC before sending to the API.
13. Display stored timestamps in browser local time.
14. Do not treat recorded validity dates as proof that an IBKR token is valid.
15. Keep validity countdown and credential verification as separate concepts.
16. Preserve existing broker lifecycle and synchronization safeguards.
17. Review SQL RPC permissions whenever changing function signatures or overloads.
18. Remember that localhost currently connects to production Supabase.
19. Do not run `npx supabase db push --linked` without reviewing the exact pending migration.
20. Preserve unrelated changes and include `docs/notes.md` when staging project work.

---

# 16. FINAL CHECKPOINT

**Completed in this session:**

- New token activation and expiration database columns.
- Database validity constraint.
- Column-level permission restrictions.
- Validity-aware Create/Restore RPC.
- Validity-aware Update RPC.
- Dedicated date-only update RPC.
- Optimistic concurrency protection.
- API route validation.
- Service-layer RPC integration.
- Edit Broker modal date inputs.
- Local-time and UTC conversion.
- No-op Save guard.
- Production migration successfully applied.
- Remote migration history confirmed.
- TFSA date persistence verified.
- Margin Account date persistence verified.
- Date-only updates confirmed not to increment connection versions.
- TypeScript passed.
- 203 automated tests passed.
- Production build passed.
- Git whitespace validation passed.

**Still outstanding:**

- Deploy the updated application code to Vercel.
- Implement Validity Remaining.
- Implement real Token Status verification.
- Complete the small Flex Credentials UI refinement.

**NEXT SESSION STARTING POINT:**

First resolve the application deployment compatibility issue caused by the new RPC permissions.

Then implement Validity Remaining, Token Status, and the remaining UI refinement.

**Do not rebuild the completed date-persistence architecture unless a specific defect is identified.**

**END OF DECEMBER 28 ADDENDUM**