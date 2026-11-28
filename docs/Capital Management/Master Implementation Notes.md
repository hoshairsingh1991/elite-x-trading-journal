# Elite X Trading Journal
# Capital Management — Master Implementation Notes

**Project:** Elite X Trading Journal  
**Module:** Capital Management  
**Checkpoint:** November 28, 2026
**Primary stack:** Next.js 16.2.6, React, TypeScript, Tailwind CSS, Supabase, PostgreSQL, Vercel
**Status:** Account taxonomy implemented and manually tested. Transaction history pagination is integrated. Pending transaction actions and permanent deletion are wired into the UI. Transaction end-to-end verification and broader production-readiness work remain in progress.

> **Checkpoint rule:** This document distinguishes implementation, deployment, build verification, manual user testing, and outstanding verification. A successful build does not prove database behavior. A deployed migration does not prove every UI workflow. Do not promote an item to PASS without evidence.

---

# 1. Project Scope and Product Boundary

Capital Management is a financial account and capital-movement module within Elite X Trading Journal.

Its purpose is to record and analyze cash movements involving brokerage accounts and other supported financial accounts.

Core functionality:

- Brokerage and other account management.
- Deposits.
- Withdrawals.
- Transfers between accounts.
- Same-currency and cross-currency transfers.
- Pending, completed, and cancelled transaction states.
- Transaction completion and cancellation.
- Transaction editing where permitted.
- Transaction deletion subject to database safeguards.
- Account and transaction history.
- Account funding and capital activity analytics.
- Date, account, broker, and currency filtering.
- Paginated transaction history.

Capital Management is a financial ledger for tracking funding and capital movement. It is not a trading execution ledger and is not a brokerage cash-balance engine.

## 1.1 Separation from trading analytics

Capital transactions must never mutate or be treated as:

- Canonical trade executions.
- FIFO trade pairing.
- Realized trading P&L.
- Trading commissions.
- Trade performance analytics.
- Trade journal records.
- Open positions.

Deposits, withdrawals, and transfers are account-level financial movements, not trades.

This boundary is architectural and must remain intact as the application expands.

## 1.2 Financial-data principles

- Database values are canonical.
- Database RPCs are authoritative transaction boundaries.
- Frontend validation improves UX but never replaces database validation.
- Financial amounts must not be silently rounded or converted.
- Currency and precision semantics must be explicit.
- Data ownership must be enforced server-side.
- Mutations must be atomic.
- Retries must not create duplicate transactions.
- Permanent deletion must be explicit, confirmed, and constrained.
- Partial datasets must not be presented as complete analytics.

---

# 2. Current Implementation Status

| Area | Current state | Evidence/status |
|---|---|---|
| Capital account database foundation | Implemented | Earlier foundation migrations applied |
| Account taxonomy | Implemented | Manual Create/Edit and persistence tests passed |
| Account taxonomy migration 005 | Applied | Remote function metadata and permissions inspected |
| Account Create/Edit frontend | Implemented | User manually tested |
| Account archive backend | Implemented | UI lifecycle still requires review/testing |
| Transaction database foundation | Implemented | Existing Capital transaction RPC layer |
| Transaction Create UI/storage | Implemented | End-to-end test matrix still outstanding |
| Transaction Edit | Wired for completed rows | Full lifecycle testing remains |
| Pending transaction Complete/Cancel | Wired | User-facing dialog and optimistic concurrency timestamp are used |
| Transaction history pagination | Integrated | `useCapitalTransactionHistory` + paginated table |
| Broker history filtering | Migration deployed | Includes unassigned broker handling |
| Exact history count | Migration deployed | Count is used for total count/page count |
| Permanent Delete UI | Wired | User confirmed deletion works |
| Delete confirmation modal | Implemented | Uses Elite X custom confirmation styling |
| Delete backend RPC | Existing implementation | Hard-delete safeguards in database |
| Production build | Passed after delete wiring | Re-run after the latest small key/alignment changes |
| Full transaction E2E testing | Incomplete | Controlled test plan below |
| Analytics completeness | Requires verification | Page uses a separate aggregate transaction-loading path |
| Automated Capital test coverage | Incomplete | Add adapter, component, and database integration coverage |

## 2.1 Latest known Git checkpoint

The latest confirmed pushed baseline before the current delete-flow work was:

- Commit: `a1ff6b7`
- Message: `Complete capital transaction history pagination`
- Status: User previously confirmed the push succeeded.

The Delete Transaction UI work was started after that checkpoint. It includes changes to the transaction table, Capital page, and a new confirmation dialog. The final current Git status has not been inspected from the user's local Mac and must be checked before staging.

---

# 3. Engineering and Change-Control Principles

1. Correctness and data integrity take priority over quick frontend fixes.
2. Use canonical domain types. Avoid UI-only duplicate models for financial records.
3. Keep UI, storage, and database responsibilities separated.
4. Keep database RPCs authoritative for permissions, validation, atomicity, and financial integrity.
5. Never trust frontend account IDs, owner IDs, status, or exchange-rate values without backend validation.
6. Do not modify a migration that has already been applied to a shared or production database.
7. Add a new migration for every schema or database-function change.
8. Review authorization, RLS, function ownership, grants, and search paths when changing RPCs.
9. Validate RPC response shapes before mapping data.
10. Preserve idempotency behavior on retry.
11. Preserve existing page layout and visual hierarchy unless a redesign is explicitly requested.
12. Prefer incremental, narrow, testable changes.
13. Keep the established premium dark Capital Management visual language.
14. Standard card/dialog corner radius is generally 8px unless an existing component has an intentional exception.
15. Preserve user-authored files under `docs/`; inspect and stage them deliberately.
16. Distinguish facts, inferred behavior, and outstanding assumptions in code reviews and checkpoints.

---

# 4. Architecture Overview

Capital Management uses a layered architecture.

## 4.1 Frontend layer

Responsibilities:

- Render the Capital Management page.
- Display accounts and transaction history.
- Display account and transaction metrics.
- Collect account and transaction input.
- Provide client-side validation.
- Manage loading, saving, error, and retry states.
- Control dialogs and drawers.
- Submit structured operations to the storage layer.
- Refresh affected views after successful mutations.

The frontend is not authoritative for transaction integrity or ownership.

## 4.2 Storage layer

Responsibilities:

- Call explicitly exposed `capital_api` RPCs.
- Pass structured, typed inputs.
- Propagate and classify database errors.
- Validate RPC response shapes.
- Parse database rows.
- Map database rows to canonical frontend models.
- Normalize optional input strings.
- Validate response values and supported enums.
- Load and paginate transaction history.

## 4.3 Database/API layer

Responsibilities:

- Authenticate the user.
- Enforce ownership.
- Validate account eligibility.
- Validate transaction shape and currency relationships.
- Preserve canonical data.
- Apply state-transition rules.
- Provide atomic mutations.
- Enforce idempotency.
- Protect concurrent operations.
- Enforce deletion safeguards.

## 4.4 Main call flow

Frontend:

`Next.js page/component → Supabase client → capital_api RPC`

Database:

`capital_api function → capital_private implementation → canonical Capital tables`

The frontend should call `capital_api`, not private implementation functions or private financial tables directly.

---

# 5. Database Schemas and Security Boundary

## 5.1 `capital_api`

Public-facing RPC schema used by the application.

The frontend calls exposed API functions rather than writing directly to private Capital tables.

## 5.2 `capital_private`

Private implementation schema containing underlying database functions and financial tables.

The frontend must not call private implementation functions or access private tables directly.

## 5.3 Security policy

Security configuration must be verified per function. Do not assume all API wrappers use the same security mode.

The account taxonomy implementation was verified with:

- API wrapper: `SECURITY INVOKER`.
- Private implementation: `SECURITY DEFINER`.
- Empty function `search_path`.
- `postgres` ownership.
- Explicit execution grants.
- Authenticated execution permitted.
- Anonymous execution denied.

The transaction API security correction is tracked separately in migration:

`supabase/migrations/20261121000200_capital_transaction_api_security_correction.sql`

That correction was applied as part of the transaction foundation. Verify deployed function metadata and privileges directly before changing or relying on a specific transaction RPC security mode.

## 5.4 Security requirements for all future RPCs

- Derive the authenticated user from `auth.uid()`.
- Reject unauthenticated calls.
- Validate ownership independently of frontend input.
- Use explicit schema-qualified object names.
- Use an empty `search_path` for security-sensitive functions.
- Review `SECURITY INVOKER` versus `SECURITY DEFINER` intentionally.
- Review function owner and all `EXECUTE` grants.
- Deny anonymous execution.
- Avoid direct authenticated access to private implementation functions when API wrappers are the intended boundary.
- Avoid information leaks when an identifier belongs to another user.
- Do not expose raw internal errors directly to end users without a safe error layer.

---

# 6. Database Migration History

Capital Management uses migration-based deployment.

## 6.1 Transaction foundation and security correction

Known migration:

`20261121000200_capital_transaction_api_security_correction.sql`

Purpose: correct the transaction API/private execution boundary and privileges.

The transaction foundation migration series was deployed before the November 22 account taxonomy work. The original checkpoint records foundational migrations 001–007 as applied. Confirm exact filenames in `supabase/migrations/` rather than reconstructing names from memory.

## 6.2 Account metadata and taxonomy migrations

| Migration | Purpose | Recorded state |
|---|---|---|
| `20261122000100` | Capital account metadata | Applied |
| `20261122000200` | Manual account ambiguity correction | Applied |
| `20261122000300` | Capital account taxonomy | Applied |
| `20261122000400` | Manual account `RETURNING` alias correction | Applied |
| `20261122000500_capital_account_taxonomy_update_semantics.sql` | Explicit taxonomy Update semantics | Applied |

### Migration 003 — Account taxonomy

Added account taxonomy fields and the associated Create, Update, List, and Archive implementation.

The migration was manually applied through the Supabase SQL Editor. It was initially missing from remote migration history.

### Migration 004 — Manual account creation correction

Corrected account creation to use an explicit insert alias:

```sql
INSERT INTO capital_private.accounts AS inserted (...)
...
RETURNING inserted.id INTO v_account_id;
```

The deployed implementation was inspected and confirmed to match the local correction.

### Migration history reconciliation

Migrations 003 and 004 had been deployed but were not registered in the remote migration ledger.

The user successfully reconciled migration history with:

```bash
npx supabase migration repair 20261122000300 20261122000400 --status applied --linked
```

A subsequent linked migration list confirmed local and remote history matched through migration 004. This repaired migration history; it did not re-run either migration.

### Migration 005 — Explicit taxonomy Update semantics

File:

`supabase/migrations/20261122000500_capital_account_taxonomy_update_semantics.sql`

Added a trailing parameter to distinguish omitted taxonomy fields from intentional clearing:

```sql
p_taxonomy_fields_provided BOOLEAN DEFAULT FALSE
```

When `FALSE`:
- Preserve legacy behavior.
- NULL means preserve the existing taxonomy value.

When `TRUE`:
- Treat ownership taxonomy fields as a complete replacement group.
- Explicit NULL clears the corresponding value.

Fields controlled by this flag:
- `ownership`
- `ownership_custom`
- `registration`

The storage Update call sends:

```ts
p_taxonomy_fields_provided: true
```

The flag does not control account name, broker name, category, subtype, currency, account-number last four, Trading Mode, or Custom Trading Mode. Existing account-number sentinel behavior and Trading Mode behavior remain separate.

Migration 005 was applied using:

```bash
npx supabase db push --linked
```

The dry run identified migration 005 as the only pending migration. The migration then applied successfully. Remote function signatures, security configuration, ownership, and permissions were inspected afterward.

## 6.3 Transaction history migrations — November 28

| Migration | File | Purpose | Recorded state |
|---|---|---|---|
| `20261128000100` | `20261128000100_capital_transaction_broker_filter.sql` | Support broker filtering in transaction history, including unassigned broker matching | Applied to linked Supabase |
| `20261128000200` | `20261128000200_capital_transaction_history_count.sql` | Provide exact filtered transaction count for history pagination | Applied to linked Supabase |

The user ran the linked Supabase migration deployment and verified the migration list was synchronized after these changes.

No new database migration was needed for the November 28 Delete Transaction UI connection. The delete RPC already existed in the transaction database layer.

## 6.4 Migration policy

For every future database change:

1. Inspect the current deployed schema and function definitions.
2. Review the full SQL migration.
3. Review permissions and ownership.
4. Review RLS and authorization implications.
5. Check concurrency and transaction integrity.
6. Check backward compatibility.
7. Confirm function signatures and PostgREST exposure.
8. Apply using the linked migration workflow.
9. Verify deployed state directly.
10. Verify migration history.

Never edit an already-applied migration to change deployed behavior.

---

# 7. Capital Account Data Model

Primary table:

`capital_private.accounts`

The account implementation includes these canonical database fields:

| Database field | Purpose |
|---|---|
| `id` | Account UUID |
| `user_id` | Authenticated account owner |
| `account_name` | User-facing account name |
| `broker_name` | Broker or financial institution |
| `account_type` | Canonical account category |
| `account_subtype` | Additional account classification |
| `currency` | Account currency |
| `account_source` | Manual or broker-import source |
| `external_account_id` | External broker identity |
| `status` | Active or archived |
| `account_number_last4` | Last four account-number digits |
| `trading_mode` | Brokerage trading mode |
| `ownership` | Account ownership category |
| `ownership_custom` | Custom ownership description |
| `registration` | Account registration |
| `trading_mode_custom` | Custom Trading Mode description |
| `created_at` | Creation timestamp |
| `updated_at` | Last update timestamp |

Known database defaults include:
- `account_type`: `brokerage`
- `currency`: `UNKNOWN`
- `account_source`: `manual`
- `status`: `active`
- `trading_mode`: `unknown`

The exact schema and constraints in the deployed database remain authoritative.

## 7.1 Account categories

Current account category options:

- Brokerage
- Bank
- Cash
- Other

Stored category values:

- `brokerage`
- `bank`
- `cash`
- `other`

## 7.2 Account ownership

The current agreed ownership taxonomy is:

- Individual
- Joint
- Business/Corporate
- Trust
- Custodial
- Other

Ownership is stored in a TEXT column, not a dedicated PostgreSQL enum.

The November 22 source notes recorded an earlier five-option UI set (Individual, Joint, Corporate, Trust, Other). The current six-option product taxonomy above is the newer agreed direction. Confirm the final display labels and stored values against the latest local `ManageAccountsDrawer.tsx` and account storage implementation before changing the taxonomy again.

### Custom Ownership

- Optional for ordinary ownership categories.
- Displayed only when Ownership is Other.
- Required when Ownership is Other.
- Maximum length: 80 characters.
- Empty values normalize to NULL.

The ownership field has a maximum length of 40 characters.

## 7.3 Account registration

Registration:

- Optional.
- Free-text and extensible.
- Trimmed before saving.
- Empty values normalized to NULL.
- Maximum length: 80 characters.

Examples include:

Canadian:
- TFSA
- RRSP
- FHSA
- RESP
- RRIF

United States:
- IRA
- Roth IRA
- 401(k)

The registration field is intentionally not restricted to a fixed global enum.

## 7.4 Trading Mode

Supported stored values:

| Stored value | Display label |
|---|---|
| `unknown` | Unknown |
| `cash` | Cash |
| `margin` | Margin |
| `portfolio_margin` | Portfolio Margin |
| `limited_margin` | Limited Margin |
| `other` | Other |

Non-brokerage accounts use:

`not_applicable`

### Custom Trading Mode

- Visible only when Trading Mode is Other.
- Required when Trading Mode is Other.
- Maximum length: 80 characters.
- Cleared when the selected Trading Mode changes away from Other.

The database validates Trading Mode against supported values.

## 7.5 Account number last four

- Optional.
- Must contain exactly four digits when supplied.
- Stored in `account_number_last4`.
- Must not be treated as a full account number.
- Existing Update RPC sentinel behavior preserves the value when the caller omits it; intentional clearing must follow the established storage/RPC contract.

---

# 8. Account Database Constraints and Validation

The account table/RPC layer validates:

- Valid account categories.
- Valid account sources.
- Valid account statuses.
- Supported currencies.
- Supported Trading Modes.
- Account name and broker name validity.
- Account subtype length and validity.
- Last-four account number format.
- Ownership length.
- Custom Ownership length.
- Registration length.
- Custom Trading Mode length.
- Broker-import identity requirements.
- External account identity requirements.

Maximum lengths recorded in the account implementation:

| Field | Maximum |
|---|---:|
| Ownership | 40 |
| Custom Ownership | 80 |
| Registration | 80 |
| Custom Trading Mode | 80 |

The database performs authoritative trimming and conditional validation. Frontend and storage validation exist for faster feedback and consistent payloads, but are not security boundaries.

---

# 9. Account Management RPC Architecture

| Operation | API function | Private implementation |
|---|---|---|
| List | `capital_api.list_accounts` | `capital_private.list_accounts_impl` |
| Create | `capital_api.create_manual_account` | `capital_private.create_manual_account_impl` |
| Update | `capital_api.update_account` | `capital_private.update_account_impl` |
| Archive | `capital_api.archive_account` | `capital_private.archive_account_impl` |

## 9.1 Create Account

The Create implementation:

1. Checks `auth.uid()`.
2. Validates account name.
3. Normalizes broker and account metadata.
4. Validates category and currency.
5. Validates Trading Mode.
6. Validates ownership fields.
7. Requires Custom Ownership when Ownership is Other.
8. Requires Custom Trading Mode when Trading Mode is Other.
9. Validates field lengths.
10. Inserts a manual account.
11. Returns the canonical account record.

The deployed implementation uses the explicit insert alias for the generated account ID.

## 9.2 Update Account

The Update implementation:

- Validates authentication.
- Validates account fields.
- Protects ownership boundaries.
- Protects broker integration identity.
- Validates last-four account number behavior.
- Validates Trading Mode and custom values.
- Validates Registration and Ownership.
- Updates only the authenticated user's account.
- Returns the canonical updated account record.

Broker-name changes are restricted to appropriate manual accounts without an external account ID.

The taxonomy Update contract uses `p_taxonomy_fields_provided` to distinguish preserve from clear behavior.

## 9.3 Archive Account

The private archive implementation:

- Checks authentication.
- Locks the user-owned account row.
- Confirms account existence and ownership.
- Prevents archiving when a pending transaction references the account.
- Changes the account status to archived.

Archived accounts must not be available for new transaction creation.

The backend archive implementation exists. The archive UI and full account lifecycle require another focused review and test pass. Do not assume all archive UX is verified solely because the RPC exists.

---

# 10. Account Frontend Implementation

## 10.1 Main account drawer

File:

`components/capital/ManageAccountsDrawer.tsx`

Responsibilities:

- Create accounts.
- Edit accounts.
- Load existing account values into Edit state.
- Validate account fields.
- Show errors.
- Display active and archived accounts.
- Submit Create/Update/Archive callbacks to the parent.

The established drawer layout was preserved during taxonomy work.

## 10.2 Create and Edit fields

The form supports:

- Account Name.
- Broker / Institution.
- Account Category.
- Account Subtype.
- Account Number (Last 4 Digits).
- Currency.
- Trading Mode.
- Ownership.
- Custom Ownership.
- Registration.
- Custom Trading Mode.

Conditional behavior:

- Custom Ownership appears only for Ownership Other.
- Custom Trading Mode appears only for Trading Mode Other.
- Trading Mode is hidden for non-brokerage accounts.
- Changing away from Other clears the corresponding custom field state.
- Non-brokerage accounts persist `not_applicable` for Trading Mode.

The Edit form loads the saved canonical values and sends the edited values through the parent callback. The earlier issue where Edit sent hardcoded NULL taxonomy values was corrected.

## 10.3 Category transitions

Non-brokerage categories:
- Bank
- Cash
- Other

These categories must not expose a Trading Mode selector.

When moving from Brokerage to a non-brokerage category, Trading Mode is not applicable. When moving back to Brokerage, the selector reappears. Do not incorrectly restore stale Custom Trading Mode state.

---

# 11. Account Storage Layer

File:

`lib/storage/supabaseCapitalStorage.ts`

Responsibilities:

- Database row types.
- Create/Update input types.
- Response parsing and mapping.
- Input normalization.
- Field length validation.
- RPC calls.
- Error handling.

Canonical frontend `BrokerageAccount` fields include:

- `id`
- `name`
- `broker`
- `type`
- `accountCategory`
- `accountSubtype`
- `ownership`
- `ownershipCustom`
- `registration`
- `accountNumberLast4`
- `tradingMode`
- `tradingModeCustom`
- `baseCurrency`
- `source`
- `status`

The storage normalizer trims optional strings, converts empty values to NULL, enforces configured maximum lengths, and validates last-four account number format.

## 11.1 Create

Calls:

`capital_api.create_manual_account`

Sends supported account taxonomy fields. Create does not use the taxonomy Update flag.

## 11.2 Update

Calls:

`capital_api.update_account`

Sends the complete nullable taxonomy state and:

```ts
p_taxonomy_fields_provided: true
```

This is required to apply intentional NULL clearing under migration 005.

## 11.3 Call-site audit

An earlier source search used:

```bash
git grep -n -E 'updateCapitalAccount|update_account|onUpdate' -- app components lib supabase
```

The Capital account Update path was confirmed:

`ManageAccountsDrawer.tsx → app/capital/page.tsx → updateCapitalAccount() → capital_api.update_account()`

No additional Capital account Update RPC callers were identified in the searched application source. Other `onUpdate` matches were unrelated editor callbacks.

---

# 12. Account Taxonomy Functional Testing

The following manual tests were recorded as passing in the prior checkpoint.

## 12.1 Create Brokerage account

Test account:
- Account Name: Taxonomy Test – Brokerage
- Broker: Test Broker
- Category: Brokerage
- Subtype: Taxable
- Ownership: Other
- Custom Ownership: Test Ownership
- Registration: Test Registration
- Trading Mode: Other
- Custom Trading Mode: Test Trading Mode
- Currency: CAD

The account saved successfully and could be opened in Edit.

**Result: PASS**

## 12.2 Edit persistence

- Reopened the account.
- Edited taxonomy values.
- Saved.
- Refreshed the browser.
- Reopened Edit and checked saved values.

**Result: PASS**

## 12.3 Ownership and Registration clearing

Test:
1. Change Ownership from Other to Individual.
2. Clear Registration.
3. Save.
4. Refresh.
5. Reopen Edit.

Expected:
- Ownership = Individual.
- Custom Ownership = NULL.
- Registration = NULL.

**Result: PASS**

## 12.4 Custom Trading Mode clearing

Test:
1. Change Trading Mode from Other to Margin.
2. Save.
3. Refresh.
4. Reopen Edit.

Expected:
- Trading Mode = Margin.
- Custom Trading Mode = NULL.

**Result: PASS**

## 12.5 Required custom fields

- Ownership Other with empty Custom Ownership is rejected.
- Trading Mode Other with empty Custom Trading Mode is rejected.

**Result: PASS for both**

## 12.6 Non-brokerage account behavior

A `Taxonomy Test – Bank` account was created.

Verified:
- Trading Mode is hidden for Bank.
- Account creation succeeds.
- Account Subtype can be edited and persists after refresh.
- Trading Mode remains hidden in Edit.

**Result: PASS**

## 12.7 Limited Margin

Selected Limited Margin, saved, refreshed, and reopened Edit.

**Result: PASS**

## 12.8 Category transitions

Tested:

`Brokerage → Bank → Brokerage`

Verified:
- Trading Mode disappears for Bank.
- Category persists.
- Trading Mode reappears for Brokerage.
- Previous custom Trading Mode data is not incorrectly restored.

**Result: PASS**

## 12.9 Ownership option tests

The prior checkpoint recorded tests for:
- Individual
- Joint
- Corporate
- Trust
- Other

**Result: PASS for the options available at that time**

The newer Custodial option in the current agreed taxonomy should be verified separately if it has been added since those tests.

## 12.10 Account verification summary

| Test | Recorded result |
|---|---|
| Create Brokerage account | PASS |
| Save taxonomy values | PASS |
| Edit existing taxonomy | PASS |
| Verify after browser refresh | PASS |
| Clear Custom Ownership | PASS |
| Clear Registration | PASS |
| Clear Custom Trading Mode | PASS |
| Require Custom Ownership | PASS |
| Require Custom Trading Mode | PASS |
| Create Bank account | PASS |
| Edit Bank account | PASS |
| Hide Trading Mode for non-brokerage | PASS |
| Limited Margin persistence | PASS |
| Brokerage/Bank category transition | PASS |
| Ownership options available at the time | PASS |
| Newer Custodial option | Reverify |

These are manual tests. They do not replace automated unit, RPC contract, or database integration tests.

---

# 13. Canonical Transaction Data Model

Transaction types:

- `DEPOSIT`
- `WITHDRAWAL`
- `TRANSFER`

Transaction statuses:

- `PENDING`
- `COMPLETED`
- `CANCELLED`

Canonical frontend type:

`CapitalTransaction`

Fields recorded in the model:

- `id`
- `date`
- `effectiveDate`
- `type`
- `status`
- `amount`
- `currency`
- `fromAccountId`
- `toAccountId`
- `receivedAmount`
- `receivedCurrency`
- `exchangeRate`
- `method`
- `counterpartyInstitution`
- `referenceNumber`
- `notes`
- `reversalOfTransactionId`
- `reversalReason`
- `createdAt`
- `updatedAt`

Database values remain canonical. Do not create competing UI-only representations for persistent transaction facts.

---

# 14. Transaction Database Validation and Lifecycle

The database must not trust frontend-supplied:

- Account IDs.
- Transaction IDs.
- Account status.
- Transaction status.
- Ownership claims.
- Exchange-rate or receiving-side values without backend validation.

## 14.1 Ownership and account eligibility

Transaction operations must validate that each referenced account belongs to the authenticated user.

Archived accounts must not be eligible for new transactions.

For a transfer, both source and destination accounts must belong to the authenticated user, be eligible, and be different accounts.

## 14.2 Deposit

Required:
- Destination account.
- Amount.
- Currency.
- Transaction date.

The destination account must be owned by the authenticated user and eligible.

## 14.3 Withdrawal

Required:
- Source account.
- Amount.
- Currency.
- Transaction date.

The source account must be owned by the authenticated user and eligible.

## 14.4 Transfer

Required:
- Source account.
- Destination account.
- Source amount.
- Source currency.
- Transaction date.

Source and destination must be different, user-owned, eligible accounts.

A same-account transfer must be rejected.

For cross-currency transfers:
- Receiving amount.
- Receiving currency.
- Exchange rate.

For same-currency transfers:
- Receiving amount equals source amount.
- Exchange rate is 1.
- Source and receiving currencies match.

## 14.5 Status behavior

- Pending transaction: not yet completed; effective date must be NULL.
- Completed transaction: effective date is required.
- Cancelled transaction: no longer pending; it remains a historical transaction until deleted under the delete rules.

Pending completion and cancellation are state transitions, not simple UI-only status edits.

## 14.6 Concurrency

Transaction creation includes account-level locking and deterministic lock ordering.

Pending completion and cancellation use an `expectedUpdatedAt` value to protect against stale updates. The database remains authoritative for state transitions.

---

# 15. Transaction RPC Architecture

Known API operations:

| Operation | API function |
|---|---|
| List transactions | `capital_api.list_transactions` |
| Create transaction | `capital_api.create_transaction` |
| Complete pending transaction | `capital_api.complete_transaction` |
| Update transaction | `capital_api.update_transaction` |
| Cancel pending transaction | `capital_api.cancel_transaction` |
| Delete transaction | `capital_api.delete_transaction` |

Private implementations live in `capital_private`.

The exact private implementation signatures and deployed security settings must be inspected before modifying them.

## 15.1 Create transaction parameters

The Create RPC supports:

| Parameter | Purpose |
|---|---|
| `p_idempotency_key` | Retry and duplicate protection |
| `p_transaction_type` | Deposit, withdrawal, or transfer |
| `p_status` | Pending, completed, or cancelled |
| `p_amount` | Transaction amount |
| `p_currency` | Transaction currency |
| `p_from_account_id` | Source account |
| `p_to_account_id` | Destination account |
| `p_received_amount` | Receiving-side amount |
| `p_received_currency` | Receiving currency |
| `p_exchange_rate` | Transfer exchange rate |
| `p_transaction_date` | Transaction date |
| `p_effective_date` | Completion date |
| `p_method` | Transaction method |
| `p_counterparty_institution` | Institution/counterparty |
| `p_reference_number` | External reference |
| `p_notes` | User notes |

The database performs validation, ownership checks, account checks, idempotency checks, locking, and atomic creation.

---

# 16. Transaction Idempotency

Idempotency protects against duplicate financial transactions when the client retries a request.

Relevant scenarios:
- User double-clicks Save.
- Request times out.
- Database commits but the client does not receive the result.
- User retries after an error.
- Browser or network repeats a request.
- Same transaction is submitted more than once unintentionally.

## 16.1 Database behavior

- Same key + same payload: return the existing canonical transaction.
- Same key + different payload: reject.
- Reuse after deletion: reject reuse of the previous idempotency key.
- Unresolvable/orphaned idempotency relationship: fail closed.

Database uniqueness remains authoritative.

## 16.2 Frontend behavior

The transaction drawer uses an `idempotencyRef` holding:
- Payload fingerprint.
- Idempotency key.

The fingerprint is based on the transaction payload before the key is added:

```ts
JSON.stringify(transactionPayload)
```

Contract:
- Same payload retry: reuse existing key.
- Changed payload: generate a new key.
- Failed submission: preserve the key for safe retry.
- Successful submission: clear the key and close the drawer.

Frontend idempotency complements database idempotency; it does not replace it.

---

# 17. Currency Architecture and Financial Precision

Supported currencies:

- CAD
- USD
- EUR
- GBP
- JPY
- INR

Expected display/input precision:
- JPY: zero decimal places.
- Other supported currencies: two decimal places.

Precision must be consistent across:
- Frontend input.
- Database validation.
- Storage.
- Transaction display.
- Analytics.

## 17.1 Multi-currency transfer rules

A cross-currency transfer may contain:
- Source amount.
- Source currency.
- Receiving amount.
- Receiving currency.
- Exchange rate.

Same-currency transfer:
- Same source and receiving currency.
- Receiving amount equals source amount.
- Exchange rate equals 1.

Cross-currency transfer:
- Receiving currency differs from source currency.
- Receiving amount must be valid.
- Exchange rate must be valid.
- The database must enforce the relationship.

The frontend must not silently modify canonical values.

## 17.2 Precision risk

JavaScript `number` is not decimal-safe for financial arithmetic. Monetary input, calculations, serialization, and formatting require a deliberate precision strategy.

The database numeric representation remains canonical. Avoid introducing additional frontend rounding or floating-point drift. Evaluate `decimal.js` or an equivalent decimal-safe strategy where arithmetic requires it. Do not change the canonical model casually; define serialization and rounding rules first.

---

# 18. Main Capital Management Page and Data Flow

Main page:

`app/capital/page.tsx`

Responsibilities:
- Load account data.
- Load transaction data used by account/activity analytics.
- Manage loading, error, and retry states.
- Manage selected date range, broker, account, and currency filters.
- Integrate account and transaction components.
- Own Create, Update, Complete, Cancel, and Delete persistence callbacks.
- Refresh transaction data after successful mutations.
- Display success notices.

Account and transaction loading states are separate.

## 18.1 Transaction refresh state

The page maintains `transactionsRetry`.

Successful Create, Update, Complete, Cancel, and Delete operations increment this state.

The page uses this value in two places:
1. A page-level transaction load effect used by existing Capital metrics/activity data.
2. `useCapitalTransactionHistory` as its `refreshKey`, which reloads the filtered paginated table.

This ensures mutations request refreshed data for both paths.

## 18.2 Important distinction: history versus analytics

The paginated Transaction History table has a dedicated paginated hook.

The page also maintains a separate `transactions` collection for existing metrics and analytics. That path calls `loadCapitalTransactions()` separately.

Do not assume that wiring pagination into the history table automatically makes metrics comprehensive. Verify whether the page-level load retrieves the complete dataset or only the default storage page. If it is limited, metrics and activity summaries may still be partial.

This is a production-readiness risk and must be resolved before presenting financial totals as complete.

---

# 19. Add Transaction Drawer

File:

`components/capital/AddTransactionDrawer.tsx`

Responsibilities:
- Deposit, Withdrawal, Transfer forms.
- Transaction status.
- Amount and currency.
- Source and destination accounts.
- Cross-currency receiving values.
- Transaction date.
- Method.
- Counterparty institution.
- Reference number.
- Notes.
- Frontend validation.
- Saving state.
- Idempotency fingerprint/key behavior.
- Error display.
- Successful close behavior.

The drawer uses active accounts.

Deposit:
- Destination account.

Withdrawal:
- Source account.

Transfer:
- Source account.
- Destination account.

Same-account transfers are prevented.

## 19.1 Validation recorded in the implementation

- Duplicate submission prevention through `isSaving`.
- Positive amount.
- Valid withdrawal source account.
- Valid deposit destination account.
- Valid transfer source account.
- Valid transfer destination account.
- Source and destination are different.
- Cross-currency received amount is positive and finite.
- Exchange rate is positive and finite.

Backend validation remains mandatory.

## 19.2 Persistence ownership

The drawer does not directly own the database mutation.

The parent page:
1. Receives the transaction payload.
2. Calls `createCapitalTransaction()`.
3. Waits for the RPC.
4. Increments `transactionsRetry` after success.
5. Displays a success notice.

A failed persistence request must not close the drawer as though the operation succeeded.

## 19.3 Drawer behavior to verify

Review cancel, backdrop, and header close behavior during an in-flight save. Define whether closing is blocked or whether the request continues with an explicit result message. Prevent ambiguous duplicate submissions while the first request outcome is unknown.

---

# 20. Transaction Storage Layer

File:

`lib/storage/supabaseCapitalTransactionStorage.ts`

Responsibilities:
- Transaction row types.
- Create/update/cancel/complete inputs.
- Transaction retrieval.
- RPC calls.
- Response validation.
- Type/status/currency validation.
- Database-to-frontend mapping.
- Pagination cursor handling.
- Error propagation.

Important types include:
- `CapitalTransactionRow`
- `CreateCapitalTransactionInput`
- `CapitalTransactionFilters`
- `CapitalTransactionCursor`
- `CapitalTransactionPage`

The parser validates required values and nullable fields. The mapper converts database rows to the canonical `CapitalTransaction` type.

## 20.1 Existing storage operations

- `loadCapitalTransactions()`
- `createCapitalTransaction()`
- `completeCapitalTransaction()`
- `updateCapitalTransaction()`
- `cancelCapitalTransaction()`
- `deleteCapitalTransaction()`

`deleteCapitalTransaction(transactionId)`:
- Calls `.schema("capital_api").rpc("delete_transaction", { p_transaction_id: transactionId })`.
- Throws the Supabase error when the RPC fails.
- Validates that the RPC response is a boolean.
- Returns the boolean response.

A `false` result is not success. The parent UI converts it to a safe "no longer available" error.

---

# 21. Transaction History Filtering and Pagination

Main hook:

`components/capital/useCapitalTransactionHistory.ts`

Main table:

`components/capital/RecentTransactionsTable.tsx`

The history table uses a separate paginated data path.

## 21.1 Supported filters

History filtering includes:
- Start date.
- End date.
- Account ID.
- Currency.
- Broker.

The broker filter supports an unassigned broker match for accounts/transactions whose broker association is NULL, as implemented in the November 28 broker-filter migration.

## 21.2 Backend retrieval

- Storage page size: `TRANSACTION_PAGE_SIZE = 50`.
- The storage layer requests 51 records to determine whether another page exists.
- Cursor pagination uses activity date and transaction ID.
- Activity date uses `effective_date` when available; otherwise it uses transaction date.
- Exact filtered count is supplied through the count RPC introduced by migration `20261128000200_capital_transaction_history_count.sql`.

## 21.3 UI pagination

The Transaction History table:
- Displays six rows per visible page.
- Uses placeholder rows to keep the table body height stable when fewer than six records are present.
- Displays a `Showing X–Y of Z` count.
- Displays total transaction count.
- Shows compact page numbers and ellipses.
- Disables previous/next and page controls during loading or when no page exists.
- Provides retry when the history request fails.
- Uses `transactionHistory` state returned by the hook, including current page, page count, total count, range labels, previous/next state, and page navigation callback.

## 21.4 Pagination performance limitation

Cursor-based page navigation is used. Distant page jumps may require sequential cursor fetches because the cursor for a later page depends on earlier data. This can result in many backend batches for large histories (for example, a very high page number across thousands of records).

This is a known performance limitation to measure and improve if large-history use makes it material. Do not replace cursor logic with unsafe offset assumptions without reviewing ordering and consistency semantics.

## 21.5 Analytics completeness remains separate

The history table's exact count and pagination do not guarantee that the KPI/analytics dataset is complete. See Section 18.2 and Section 30.

---

# 22. Transaction History Table and Action Rules

File:

`components/capital/RecentTransactionsTable.tsx`

The table displays:
- Date.
- Type.
- Account / Description.
- Method.
- Amount.
- Status.
- Account Status.
- Actions.

It receives transactions, accounts, loading/error state, retry callback, action callbacks, and pagination state.

## 22.1 Action matrix

| Transaction status | Available actions |
|---|---|
| PENDING | Complete, Cancel |
| COMPLETED | Edit, Delete |
| CANCELLED | Delete |

Pending records do not show permanent Delete. They must first go through the pending lifecycle.

Completed and Cancelled records can show Delete. Completed records also show Edit. Cancelled records are not presented as editable.

## 22.2 Action icon alignment

A Cancelled row has only a Delete action, while a Completed row has Edit followed by Delete.

The Cancelled row uses an empty 28px-by-28px spacer before Delete so the Delete icons line up vertically with the Delete icons in Completed rows.

This is an intentional table alignment detail. Preserve it when modifying action controls.

---

# 23. Pending Transaction Lifecycle

Component:

`components/capital/PendingTransactionActionDialog.tsx`

Parent integration:

`app/capital/page.tsx`

The parent stores:

- Transaction selected for pending action.
- Action type: `COMPLETE` or `CANCEL`.

## 23.1 Complete

The parent calls:

`completeCapitalTransaction({ transactionId, effectiveDate, expectedUpdatedAt })`

The dialog collects the completion effective date. The parent's callback passes the selected transaction's `updatedAt` as `expectedUpdatedAt`.

On success:
- Increment `transactionsRetry`.
- Display a completion success notice.
- Close the dialog.

## 23.2 Cancel

The parent calls:

`cancelCapitalTransaction({ transactionId, expectedUpdatedAt })`

On success:
- Increment `transactionsRetry`.
- Display a cancellation success notice.
- Close the dialog.

## 23.3 Concurrency behavior

The `expectedUpdatedAt` timestamp protects against stale UI state. The database must reject a stale mutation rather than silently overwriting a newer transaction state.

## 23.4 Pending action controls

In the history table:
- Complete uses a check-circle action.
- Cancel uses the trash-style action icon but means Cancel Pending, not permanent Delete.

Do not conflate pending cancellation with hard deletion.

---

# 24. Transaction Editing

The completed transaction row displays Edit.

The parent passes the selected transaction to the existing `AddTransactionDrawer` through `transactionToEdit`.

The drawer uses the parent `onUpdate` callback, which calls:

`updateCapitalTransaction(transaction)`

On success:
- Increment `transactionsRetry`.
- Display an update success notice.

The current action matrix does not expose Edit on Pending or Cancelled transactions.

Editing restrictions must remain consistent with database lifecycle rules. The frontend must not be the only enforcement layer.

---

# 25. Permanent Transaction Deletion

Permanent Delete is now wired into Transaction History.

## 25.1 Backend contract

Existing API function:

`capital_api.delete_transaction(p_transaction_id UUID)`

Private implementation:

`capital_private.delete_transaction_impl(p_transaction_id UUID)`

The database implementation performs a permanent hard delete and applies these safeguards, based on static review of the existing migration implementation:

1. Derives identity from `auth.uid()`.
2. Rejects unauthenticated calls.
3. Requires a transaction ID.
4. Locks the user-owned target row with `FOR UPDATE`.
5. Does not disclose another user's transaction existence; unknown and non-owned targets return `false`.
6. Rejects deletion of PENDING transactions.
7. Prevents deletion of an original transaction when a reversal points to it.
8. Requires the reversal transaction to be deleted before its original.
9. Deletes only the matching user-owned transaction.
10. Returns a boolean result.

The original transaction cannot be removed first because doing so could cascade to its reversal and destroy the intended lifecycle relationship.

The database remains authoritative even when the UI hides an action.

## 25.2 Idempotency interaction

Deleting a transaction does not permit its previous idempotency key to be reused. The database idempotency record/tombstone must continue preventing reuse according to the existing contract.

Do not delete or weaken idempotency protection as part of UI deletion work.

## 25.3 Frontend storage

File:

`lib/storage/supabaseCapitalTransactionStorage.ts`

Function:

`deleteCapitalTransaction(transactionId: string): Promise<boolean>`

The function:
- Calls `capital_api.delete_transaction`.
- Throws the RPC error.
- Rejects a non-boolean response.
- Returns the boolean result.

## 25.4 Delete confirmation component

File:

`components/capital/DeleteTransactionDialog.tsx`

The dialog follows the established Elite X reusable delete-confirmation visual design. The target-specific text is:

- Title: `Delete this transaction?`
- Warning: `This transaction will be permanently deleted. This action cannot be undone.`
- Button: `Delete transaction`

The modal is rendered through `createPortal(..., document.body)` after the client component mounts.

Behavior:
- Centered full-screen overlay.
- Dark backdrop and blur.
- Backdrop click closes when no deletion is in progress.
- Escape closes when no deletion is in progress.
- Clicking inside the card does not close the modal.
- Delete is disabled during submission.
- Cancel is disabled during submission.
- Duplicate submission is prevented.
- Backend errors are displayed inside the modal.
- The modal closes only after the parent confirmation callback resolves successfully.

## 25.5 Approved delete modal visual specification

Preserve the existing tuned design unless a specific responsive issue requires adjustment:

- Overlay: fixed full-screen, `z-[9999]`, dark backdrop, 5px blur.
- Modal card: `max-w-[320px]`, `min-h-[220px]`, 8px radius.
- Border: subtle slate border.
- Background: dark blue gradient from `#0d1625` to `#080e19`.
- Padding: 24px.
- Shadow: `0 24px 80px rgba(0,0,0,0.65)`.
- Animation: fade-in and zoom-in (95%) over 200ms.
- Delete icon: centered 40px circular container, red border/background/glow, 24px trash icon.
- Title: centered, 20px, semibold, white.
- Warning: centered, 13px with 22px line height, muted slate.
- Divider: subtle horizontal slate gradient.
- Cancel button: 100px × 36px, 8px radius, 12px text.
- Delete button: 140px × 36px, 8px radius, red gradient, white trash icon, hover glow.
- Preserve the manually tuned relative offsets and spacing from the approved modal.

The "Delete transaction" label is longer than "Delete note" from the original reusable modal. Verify it does not overflow the fixed 140px delete button at the target viewport. Do not silently widen the approved modal; if it needs adjustment, decide deliberately.

## 25.6 Parent integration

File:

`app/capital/page.tsx`

State:

`transactionToDelete: CapitalTransaction | null`

The history table's `onDelete` callback sets this state.

The page renders `DeleteTransactionDialog` with:
- The selected transaction.
- A close callback that clears `transactionToDelete`.
- A confirmation callback that calls `deleteCapitalTransaction(transaction.id)`.

If the RPC returns `false`, the parent throws a safe error:

`This transaction is no longer available. Refresh transaction history and try again.`

On successful deletion:
- Increment `transactionsRetry`.
- Display `Capital transaction deleted successfully.`
- The dialog closes after the promise resolves.
- Both page-level transaction loading and paginated transaction history are asked to refresh.

## 25.7 React key handling

The Pending dialog uses a key with a `pending:` prefix and a `pending:closed` fallback.

The Delete dialog uses the selected transaction ID and a `closed` fallback.

This avoids both dialogs using the same `"closed"` sibling key. If changing these components later, keep keys unique among siblings and preserve stable identity for each selected transaction.

## 25.8 Manual delete testing to date

The user confirmed:
- Clicking Cancel closes the dialog and does not delete the transaction.
- The Delete action successfully deleted a transaction.

The screenshot showed a six-row Transaction History state with one Pending, one Cancelled, and four Completed entries. The Cancelled row displayed only Delete, as intended.

The user requested the Cancelled Delete icon to align with the Delete icons in Completed rows. A spacer was added before the Cancelled Delete button.

Not yet independently verified in the recorded test:
- Exact total-count decrement after deletion.
- The resulting page boundary when deleting the last row of the last page.
- Analytics totals after deletion.
- Deletion failure when an original transaction has a reversal.
- Stale or concurrent mutation behavior.
- Network failure/retry behavior.
- Whether all post-deletion refreshes settle without stale data.

Do not describe the Delete feature as fully production-tested yet.

---

# 26. Capital Management UI Composition

Main page:

`app/capital/page.tsx`

Current major sections include:
- Capital header and date preset selection.
- KPI grid.
- Broker/account/currency filter bar.
- Brokerage Accounts card.
- Pending Activity panel.
- Funding Activity card.
- Capital Activity Summary card.
- Paginated Transaction History table.
- About Capital Management note.
- Add Transaction drawer.
- Manage Accounts drawer.
- Pending Transaction Action dialog.
- Delete Transaction dialog.
- Dismissible success notice.

The approved premium dark layout should be preserved unless a clear UX or correctness defect is demonstrated.

---

# 27. Current File Map

## Capital page and UI

| File | Responsibility |
|---|---|
| `app/capital/page.tsx` | Main page, filters, summary data, persistence callbacks, dialogs, refresh state |
| `components/capital/ManageAccountsDrawer.tsx` | Account Create/Edit and taxonomy |
| `components/capital/AddTransactionDrawer.tsx` | Transaction Create/Edit UI, validation, idempotency |
| `components/capital/PendingTransactionActionDialog.tsx` | Pending Complete/Cancel confirmation workflow |
| `components/capital/DeleteTransactionDialog.tsx` | Permanent Delete confirmation modal |
| `components/capital/RecentTransactionsTable.tsx` | Transaction rows, status actions, paginated history UI |
| `components/capital/useCapitalTransactionHistory.ts` | Filtered cursor-based history retrieval and page state |
| `components/capital/PendingActivityPanel.tsx` | Pending transaction display |
| `components/capital/BrokerageAccountsCard.tsx` | Account list/card |
| `components/capital/FundingActivityCard.tsx` | Funding chart/activity |
| `components/capital/CapitalActivitySummaryCard.tsx` | Activity summary |
| `components/capital/CapitalMetricCard.tsx` | Metric cards |
| `components/capital/CapitalFilters.tsx` | Broker/account/currency filters |
| `components/capital/StatusBadge.tsx` | Transaction/account status display |
| `components/capital/CapitalTypeIcon.tsx` | Transaction type icon |

## Storage and domain

| File | Responsibility |
|---|---|
| `lib/capital/types.ts` | Canonical account and transaction types |
| `lib/capital/calculations.ts` | Capital calculations and labels |
| `lib/capital/analytics.ts` | Capital analytics |
| `lib/capital/helpers.ts` | Account helper functions |
| `lib/capital/formatters.ts` | Date and money formatting |
| `lib/capital/constants.ts` | Currency and other shared constants |
| `lib/storage/supabaseCapitalStorage.ts` | Account RPCs, parsing, normalization, mapping |
| `lib/storage/supabaseCapitalTransactionStorage.ts` | Transaction RPCs, parsing, mapping, cursors, deletion |

## Database and documentation

| Path | Responsibility |
|---|---|
| `supabase/migrations/` | Versioned database structures, RPCs, permissions, and corrections |
| `docs/notes.md` | User-authored project working notes; preserve intentionally |
| Capital Management master notes | This implementation checkpoint |

---

# 28. Verification Record

## 28.1 Account implementation

Manual functional coverage recorded as passing:
- Create Brokerage.
- Edit Brokerage.
- Persist taxonomy after refresh.
- Clear Custom Ownership.
- Clear Registration.
- Clear Custom Trading Mode.
- Ownership conditional validation.
- Trading Mode conditional validation.
- Create/Edit Bank.
- Hide Trading Mode for non-brokerage.
- Limited Margin persistence.
- Brokerage/Bank category transition.
- Ownership option testing for the earlier option set.

Migration 005 deployed and remote function metadata/security/permissions inspected.

## 28.2 Transaction history pagination

Recorded:
- `useCapitalTransactionHistory` integrated into the page.
- `RecentTransactionsTable` receives paginated data and controls.
- Six rows per visible page.
- Exact filtered count and page count are supplied.
- Broker filtering and count migrations applied to linked Supabase.
- Commit `a1ff6b7` for transaction history pagination was confirmed pushed.
- Production build passed at the pagination checkpoint.

The actual edge behavior of all filter combinations and distant page jumps still merits manual testing.

## 28.3 Delete integration

Recorded:
- Storage method already existed.
- Delete callback wired through `RecentTransactionsTable`.
- Delete dialog component added.
- Parent state and confirmation callback added.
- `false` RPC response is treated as an error.
- Successful mutation increments `transactionsRetry`.
- User confirmed Cancel does nothing and Delete works.
- Cancelled row Delete action alignment was adjusted.

The production build passed after the core Delete integration. The latest key and icon-alignment tweaks occurred afterward; run `git diff --check` and `npm run build` again before committing.

## 28.4 Build environment

Known environment:
- Next.js 16.2.6.
- Turbopack.
- TypeScript.
- Vercel deployment target.

Earlier builds reported:
- TypeScript completed.
- Static generation completed.
- 32 static pages generated.
- No build errors.

This is a historical build record, not a claim about the current uncommitted tree.

---

# 29. Known Issues, Risks, and Outstanding Work

## 29.1 Analytics completeness — high priority

The page's metrics and summaries use a separate transaction dataset from the paginated Transaction History table.

Verify whether `loadCapitalTransactions()` used by the page-level effect returns the full history or only a bounded default page. If bounded, deposits, withdrawals, net funding, transfers, and activity summaries can be incomplete.

Do not show partial totals as complete financial totals.

Potential solutions must be designed explicitly:
- Dedicated aggregation RPCs.
- Complete server-side aggregate queries.
- A deliberate all-history retrieval strategy with appropriate scale controls.

Do not solve this by repeatedly fetching all rows into the browser without evaluating performance.

## 29.2 Cursor pagination performance

Distant page jumps may need sequential cursor fetches. Measure performance for large transaction histories. Keep stable deterministic ordering and avoid introducing duplicate or skipped rows.

## 29.3 Account archive UI and lifecycle

Backend archive exists, but end-to-end UI/lifecycle should be reviewed:
- Archive action visibility.
- Confirmation.
- Pending transaction restriction.
- Errors.
- Refresh.
- Archived account presentation.
- Prevent new transactions from archived accounts.

## 29.4 Financial numeric precision

JavaScript floating-point risk remains. Define decimal-safe calculations, transport, rounding, and formatting rules before expanding calculations.

## 29.5 Currency-specific precision

Verify:
- JPY rejects fractional input.
- Other currencies allow at most two decimal places.
- Frontend and backend behavior match.
- Display formatting does not conceal stored precision errors.

## 29.6 Date validation and timezone behavior

Audit:
- Strict ISO date validation.
- Invalid dates.
- Timezone conversions.
- Date boundaries.
- Pending transaction dates.
- Completed transaction effective dates.
- Cursor ordering when transaction date and effective date differ.

## 29.7 Cross-currency transfer consistency

Verify source amount, source currency, received amount, receiving currency, exchange rate, database constraints, and displayed values end to end.

## 29.8 Transaction drawer during save

Review cancel/backdrop/header close while requests are in flight. The UI must not leave the user unsure whether a financial mutation committed.

## 29.9 Safe error messaging

Review whether raw database errors expose internal schema, function, constraint, or SQL details. A production error layer may need:
- Safe user-facing message.
- Internal diagnostic logging.
- Error classification.
- Retryable/non-retryable classification.

The Delete dialog currently surfaces the thrown error in its UI. Verify that only safe, intended database messages reach the user.

## 29.10 Hard-delete auditability

Delete is a permanent hard delete, not a soft delete. This removes the transaction row from the canonical ledger and can change historical funding metrics.

The current backend has safeguards for pending transactions and reversal relationships. Before production, evaluate whether financial audit requirements should prefer reversal/voiding over deleting completed records. Do not change the current behavior without an explicit product decision and migration review.

## 29.11 Reversal behavior

Verify:
- How a reversal is created.
- How original/reversal links are displayed.
- Whether a reversal itself can be deleted.
- Original deletion is rejected while a reversal exists.
- Error message is clear.
- Delete reversal first, then original, if deletion is permitted.

## 29.12 Transaction attachments

A visual attachment control is not proof of secure persisted upload.

A complete attachment implementation needs review of:
- Storage bucket.
- Access policies.
- Ownership.
- Upload validation.
- Size limits.
- MIME type.
- File access.
- Persistence.
- Deletion.
- Security.

## 29.13 Automated verification

Dedicated tests are still required:
- Storage adapter tests.
- Component tests.
- Form validation tests.
- RPC contract tests.
- Database integration tests.
- RLS regression tests.
- Authorization regression tests.
- Idempotency tests.
- Concurrency tests.
- Pagination ordering/filter/count tests.
- Delete and reversal lifecycle tests.

---

# 30. Transaction End-to-End Test Plan

Transaction creation and lifecycle must not be considered fully verified until the tests below are completed against controlled test accounts and disposable transactions.

## Phase A — Test environment readiness

- Confirm Supabase connection.
- Confirm Capital API RPCs are deployed.
- Confirm account loading works.
- Confirm at least one active, eligible account exists.
- Confirm the Capital page loads without unexpected errors.
- Record current transaction count and test data.
- Use disposable test records; do not delete meaningful financial records.

## Phase B — Deposit

Test:
- Valid deposit.
- Positive amount.
- Currency.
- Destination account.
- Transaction date.
- Pending and/or Completed status where supported.
- Database persistence.
- Transaction refresh.
- Exact UI/database value match.

## Phase C — Withdrawal

Test:
- Valid withdrawal.
- Source account.
- Amount.
- Currency.
- Transaction date.
- Completed status.
- Database persistence.
- UI display.

## Phase D — Same-currency transfer

Test:
- Source account.
- Destination account.
- Same currency.
- Receiving amount equals source amount.
- Exchange rate equals 1.
- Same-account transfer rejected.
- Database persistence.
- UI display.

## Phase E — Cross-currency transfer

Test:
- Different source and destination currency.
- Source amount and currency.
- Receiving amount and currency.
- Exchange rate.
- Frontend validation.
- Backend validation.
- Database persistence.
- UI display.

## Phase F — Pending lifecycle

Test:
- Pending transaction can be created.
- Effective date is NULL.
- Pending transaction appears in Pending Activity.
- Pending transaction is not treated as completed funding.
- Complete flow works and persists effective date.
- Cancel flow works.
- Optimistic concurrency rejects stale `updatedAt`.
- Pending rows do not expose permanent Delete.

## Phase G — Edit lifecycle

Test:
- Completed transaction opens in Edit.
- Values load correctly.
- Valid update persists.
- Refresh shows updated data.
- Pending and Cancelled rows do not offer Edit.
- Backend rejects invalid state transitions.

## Phase H — Delete lifecycle

Use disposable records.

1. Open Delete on a standalone Cancelled transaction.
2. Verify confirmation modal design and positioning.
3. Click Cancel.
4. Confirm modal closes and row remains.
5. Reopen Delete.
6. Confirm permanent deletion.
7. Verify success notice.
8. Verify history count decrements by one.
9. Verify the row disappears after refresh.
10. Verify Capital metrics/summary refresh correctly.
11. Verify deleting the last row of a page does not leave an invalid empty page.
12. Verify a Pending transaction cannot be deleted through UI or direct RPC.
13. Verify an original transaction with a reversal is rejected.
14. Verify the reversal-first constraint and error message.
15. Verify non-owned/unknown IDs do not reveal another user's record.
16. Verify network/RPC failure keeps the dialog open and allows a safe retry.
17. Verify `false` response is not reported as successful deletion.
18. Verify previous idempotency key cannot be reused after deletion.

Do not use a financially meaningful record for destructive tests.

## Phase I — Idempotency

1. Submit transaction.
2. Reproduce a retry.
3. Re-submit identical payload using the same key.
4. Confirm no duplicate.
5. Change payload.
6. Confirm a different key.
7. Save successfully.
8. Confirm key clears.
9. Create a new intentional transaction with identical details.
10. Confirm it can be created with a new key.

## Phase J — Filtering and pagination

Verify combinations of:
- Date range.
- Broker.
- Unassigned broker.
- Account.
- Currency.
- Filters with zero results.
- Filters with exactly six results.
- Filters with more than six results.
- Previous/next.
- First/last page.
- Distant page navigation.
- Exact total count.
- Stable ordering and no duplicates/skips while navigating.

## Phase K — UI refresh

Verify after successful operations:
- Correct loading state.
- Modal/drawer closes only after success.
- Success notice appears.
- History refreshes.
- Table count is accurate.
- Metrics refresh.
- Transaction appears exactly once after creation.
- Deleted transaction no longer appears.
- No stale state remains.

---

# 31. Production Readiness Roadmap

Capital Management is not production-ready solely because account taxonomy tests and builds pass.

Remaining areas:

- Account archive UI and lifecycle testing.
- Full analytics completeness.
- Cursor pagination performance at scale.
- Strict date validation.
- Currency precision enforcement.
- Decimal-safe calculations.
- Safe user-facing errors.
- Drawer behavior during in-flight mutations.
- Pending completion/cancellation concurrency.
- Reversal lifecycle and auditability.
- Transaction editing restrictions.
- Transaction filtering and search.
- Delete behavior and safeguards.
- Secure attachments.
- Large-history performance.
- Accessibility.
- Responsive behavior.
- Automated tests.
- Database integration tests.
- Concurrency testing.
- RLS and authorization regression testing.
- Idempotency regression testing.

---

# 32. Git and Release Discipline

The last confirmed pushed checkpoint before Delete Transaction UI work was:

`a1ff6b7 — Complete capital transaction history pagination`

The delete feature and latest icon-alignment work need a fresh local Git review before the next commit.

## 32.1 Expected files to review

At minimum, inspect:
- `app/capital/page.tsx`
- `components/capital/RecentTransactionsTable.tsx`
- `components/capital/DeleteTransactionDialog.tsx`
- `docs/` master notes and working notes

The storage delete method already existed before the UI integration; do not stage unrelated storage edits unless `git status` shows an intentional change.

## 32.2 Pre-commit commands

```bash
git status --short
git diff --check
git diff
npm run build
```

Inspect every changed file. Preserve `docs/notes.md` and any intentional documentation changes.

Stage only intended files. Inspect the staged diff:

```bash
git add app/capital/page.tsx \
  components/capital/RecentTransactionsTable.tsx \
  components/capital/DeleteTransactionDialog.tsx \
  docs/capital-management-master-notes.md \
  docs/notes.md

git diff --cached --check
git diff --cached --stat
git diff --cached
```

Adjust the `git add` list to match the actual intended changed files. Do not stage unrelated files merely because they are modified.

Commit and push only after reviewing the staged diff:

```bash
git commit -m "Add capital transaction deletion workflow"
git push origin main
```

Confirm push success. Do not claim a commit or push occurred until the local Git output confirms it.

---

# 33. Recommended Next Development Sequence

1. Save this updated master note in the repository documentation.
2. Run Git status and inspect all current changes.
3. Run `git diff --check` and `npm run build` after the final key/alignment edits.
4. Stage only Capital Management UI changes and intended docs.
5. Commit and push the Delete Transaction workflow.
6. Perform controlled Delete testing with disposable records.
7. Verify post-delete history count and analytics refresh.
8. Test pending, completed, cancelled, and reversal constraints.
9. Continue transaction Create/Update/Complete/Cancel and transfer E2E tests.
10. Resolve analytics completeness before production.
11. Continue broader precision, security, accessibility, and performance review.

---

# 34. Current Master Checkpoint — November 28, 2026

**Account Management taxonomy:** Implemented and manually tested. Newer Custodial option should be rechecked if not included in the earlier option test.

**Account taxonomy migration 005:** Applied and deployed function metadata/security/permissions inspected.

**Account Create/Edit persistence:** PASS in recorded manual testing.

**Intentional taxonomy clearing:** PASS.

**Conditional custom-field validation:** PASS.

**Non-brokerage account behavior:** PASS.

**Transaction database foundation:** Implemented; full E2E verification remains outstanding.

**Transaction Create drawer:** Implemented; controlled E2E test matrix remains outstanding.

**Transaction Edit:** Wired for completed transactions; full lifecycle testing remains outstanding.

**Pending Complete/Cancel:** Dialog and parent callbacks wired, with expected-updated-at concurrency value. Full E2E testing remains outstanding.

**Transaction history pagination:** Integrated using `useCapitalTransactionHistory` and `RecentTransactionsTable`. UI shows six rows per page; storage fetches 50-row cursor batches and exact count support is deployed.

**Broker history filter:** Migration applied, including unassigned broker matching.

**History count:** Migration applied and used by pagination.

**Delete backend:** Existing permanent hard-delete RPC with ownership, pending-state, and reversal safeguards.

**Delete UI:** Confirmation dialog, table callback, storage call, false-result handling, refresh, and success notice wired.

**Delete manual smoke test:** User confirmed Cancel does not delete and Delete works. Full post-delete count, analytics, reversal, and failure-mode testing remain open.

**Delete modal styling:** Uses approved Elite X reusable modal dimensions, colors, layout, offsets, and animation. Check long button label at target viewports.

**Cancelled row Delete alignment:** Spacer added so Delete icon aligns with Completed-row Delete icons.

**Duplicate React keys:** Pending dialog uses a `pending:` key prefix; Delete dialog uses a distinct `closed` fallback.

**Production build:** Passed after core Delete integration; rerun after the most recent key and icon-alignment tweaks.

**Latest confirmed pushed commit:** `a1ff6b7 — Complete capital transaction history pagination`.

**Current Delete UI commit/push:** Not yet confirmed.

**Next immediate milestone:** Review the current local Git diff, update/add the master notes, run final build and diff checks, commit and push the Delete workflow, then perform controlled destructive testing.

---

# 35. Continuation Instructions

When continuing Capital Management:

- Start from this November 28 checkpoint.
- Preserve canonical account and transaction models.
- Keep Capital Management isolated from trading execution data.
- Do not repeat already-passed taxonomy tests unless a related code change warrants regression testing.
- Do not modify applied migrations.
- Inspect deployed database state before database changes.
- Use `capital_api` RPCs from the frontend.
- Keep authorization and financial validation in the database.
- Preserve idempotency and concurrency contracts.
- Keep permanent Delete distinct from pending Cancel.
- Respect original/reversal deletion ordering.
- Do not assume paginated history means analytics are complete.
- Preserve existing UI styling unless a concrete defect justifies change.
- Preserve `docs/` content and review it before staging.
- Work incrementally, one concrete change at a time.
- Label manual tests, automated tests, build results, and deployment status separately.
- Never claim production readiness without the remaining transaction, analytics, security, precision, and scale checks.

**This is the current Capital Management master implementation checkpoint as of November 28, 2026.**
