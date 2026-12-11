## Master Notes — Logical Trade Grouping & Daily Review

**Date:** December 10, 2026
**Area:** Trade data model, IBKR import, Daily Review analytics, and trade drawer
**Status:** Logical grouping implemented; Daily Review parent-to-drawer integration verified. Further analytics and navigation fixes remain.

---

### 1. Why We Introduced Logical Trade Grouping

Previously, Daily Review could count individual fills or FIFO-generated trade allocations as separate trades.

That creates an inaccurate trade count when a single broker order is filled through multiple executions.

For example, one IBKR order may generate multiple execution records. Those executions can subsequently produce multiple FIFO allocations. They are valid records for accounting and execution history, but they should not automatically count as separate trading decisions or logical orders.

We therefore introduced a distinction between:

- **Execution:** An individual fill reported by the broker.
- **FIFO allocation:** A matched trade record produced by the existing allocation/accounting logic.
- **Logical trade:** A grouped representation of allocations that belong to the same underlying broker order.

The objective is to display and analyze a more meaningful trade count without modifying or replacing the canonical execution ledger or existing FIFO accounting.

### 2. IBKR Broker Order Identity

We introduced broker order identity into the IBKR execution import and persistence flow.

The important distinction is:

| Field | Meaning |
|---|---|
| `ExecID` | Identifies an individual broker execution/fill. |
| `OrderID` | Identifies the broker order responsible for the execution. |
| `brokerOrderId` | Elite X normalized representation of the broker order identity. |

The IBKR parser maps:

`row.OrderID` → `brokerOrderId`

The existing execution identifier remains based on `ExecID`.

**Important architectural decision:** Do not replace execution identity with broker order identity. An order can generate multiple executions, so both identifiers serve different purposes and must remain available.

The broker order ID is what allows Elite X to recognize that multiple execution-derived records originated from the same broker order.

### 3. Shared Logical Trade Grouping Engine

A shared helper was introduced:

`lib/trades/calculateLogicalTradeCount.ts`

It exports three functions:

- `groupTradesByLogicalOrder()`
- `summarizeLogicalTradeGroup()`
- `calculateLogicalTradeCount()`

#### Grouping rules

Logical grouping uses the following identity dimensions:

1. Account
2. Open/closed role
3. Broker order ID

The account dimension prevents records from different accounts from being grouped together merely because their broker order IDs match.

The open/closed role prevents different lifecycle sides from being incorrectly combined.

When a broker order ID is unavailable, the grouping logic falls back to execution identity or trade identity. This is particularly important for manual entries and records that do not have broker-provided order identity.

Manual trades must remain distinct when there is no reliable shared broker order identity. We must not merge unrelated manual records just because their other attributes look similar.

#### Why this belongs in a shared helper

Logical trade identity should not be independently reconstructed in the KPI, table, drawer, or other analytics components.

The shared helper provides one grouping contract so that different parts of Elite X can use consistent trade-count and aggregation logic.

Future analytics should reuse this helper rather than introduce component-specific grouping implementations.

### 4. Logical Trade Summary / Aggregation

`summarizeLogicalTradeGroup()` produces an aggregate representation of the grouped records.

The summary uses the existing FIFO-derived data rather than rebuilding accounting calculations from raw executions.

The group summary aggregates:

- Total quantity
- Weighted average entry price
- Weighted average exit price
- Group P&L
- Entry fees
- Exit fees
- Opened timestamp
- Closed timestamp
- Open/closed state

P&L and fees are summed from the existing allocation records. Prices are represented using group-level weighted averages.

This is important because grouping is intended to change how a trade is represented and counted, not to rewrite the existing accounting model.

**Canonical data rule:** Logical grouping is an analytics/display abstraction. It must not mutate executions, rewrite FIFO allocations, or create a second competing source of truth for accounting.

### 5. Daily Review Trade Count

Daily Review was updated to use the shared logical trade count helper.

The KPI now uses:

`calculateLogicalTradeCount(filteredSelectedTrades)`

This means the displayed trade count is based on logical groups rather than simply counting all underlying trade records.

The Daily Review table was also updated to display grouped logical trades. This keeps the table's representation consistent with the new logical trade count.

#### Validation example

During the December 10 review, the previous count of 47 execution-derived records was corrected to 30 logical trades.

The accompanying figures were:

- Logical trades: 30
- Volume: 49
- Net P&L: -$526.93 USD
- Commissions: $73.93 USD

These figures served as a practical sanity check for the grouping change. They are an example from that review, not fixed expected values for future sessions.

### 6. Daily Review Trade Drawer — Group-Aware Display

The drawer was updated to accept an optional logical trade group:

`logicalTradeGroup?: LogicalTradeGroup`

When a group is provided, the drawer calls:

`summarizeLogicalTradeGroup(logicalTradeGroup)`

It then uses the resulting summary instead of relying exclusively on the selected representative FIFO allocation.

The drawer retains fallback behavior when no logical group is supplied.

#### Group-aware display values

The drawer now derives display values for:

- `displayQuantity`
- `displayEntryPrice`
- `displayExitPrice`
- `displayOpenedAt`
- `displayClosedAt`
- `displayStatus`

The effective open/closed state is derived from the group summary when available, with the selected trade's own state used as the fallback.

This prevents the drawer's status and position information from being based only on one representative allocation when the selected logical trade contains multiple allocations.

#### Position Impact

Both open and closed Position Impact displays now use the group-level quantity and price values.

#### Financial Summary

Holding time uses the grouped opening and closing timestamps.

P&L percentage is recalculated using the group-level weighted average entry and exit prices, together with the trade side, rather than using only the representative allocation's prices.

#### Entry and Exit commission handling

The drawer separates:

- Entry commission from `entryFees`
- Exit commission from `exitFees`

Total commission is calculated from those two values.

Gross P&L is derived from net P&L plus total commission.

The previous buy/sell commission mapping was removed because the drawer timeline needs to represent entry versus exit fees, not simply buy versus sell actions.

#### Timeline

The Entry timeline event now displays group-level quantity, average entry price, entry value, entry timestamp, and entry commission.

The Exit timeline event displays the corresponding group-level exit information when the logical trade is closed.

For OPTIONS, the current drawer value calculation applies a contract multiplier of 100. For non-options, it applies a multiplier of 1. This is the current implementation assumption and should be revisited if Elite X later supports instruments with different contract multipliers.

#### Quantity precision

`formatQuantity()` now permits up to 8 fractional digits.

This avoids rounding fractional quantities to whole numbers in the drawer.

### 7. Parent-to-Drawer Group Integration

The integration was checked in:

`components/dashboard/daily-review/DailyReviewModal.tsx`

The parent derives:

`logicalTradeGroups = groupTradesByLogicalOrder(filteredSelectedTrades)`

It derives `selectedLogicalTradeGroup` by finding the group containing the current `selectedTrade.id`.

The group is then passed to the drawer through:

`logicalTradeGroup={selectedLogicalTradeGroup ?? undefined}`

This is derived during rendering rather than maintained as separate selection state. That avoids introducing another independently updated state value that could become stale when the selected trade or account changes.

The selected group is therefore matched against the currently selected trade.

**Integration status:** The parent-to-drawer prop wiring and group selection logic have been reviewed and verified.

### 8. Tests and Verification Recorded

The following checks had passed earlier in this workstream:

- Logical trade grouping tests: 6 tests passed.
- Logical trade summary test passed.
- IBKR CSV parser tests passed.
- Production build passed after the broker order ID parser/persistence changes.

The final drawer and parent integration were reviewed in source code during this session.

A fresh production build and targeted test run after the latest drawer integration have not been confirmed in this session. Run them before committing.

### 9. Important Follow-up Items — Not Yet Resolved

These are deliberately recorded as follow-up work. They are not considered completed merely because the drawer now receives a logical trade group.

**A. Previous/Next navigation**

The current `DailyReviewModal.tsx` navigation index is still calculated from `filteredSelectedTrades`, which contains the underlying trade records.

We need to determine whether previous/next should navigate logical groups rather than individual FIFO allocations. Otherwise, multiple allocations belonging to the same logical trade could potentially appear as separate navigation steps.

**B. Review status semantics**

Review status currently uses entry and exit execution identifiers. We need to verify whether review status should apply to an entire logical trade group or remain associated with individual allocation pairs.

**C. Notes association**

Trade notes are currently tracked using trade IDs. We need to decide whether notes should remain tied to individual allocation records or become group-aware in the Daily Review experience.

**D. Contract multipliers**

The drawer currently applies a multiplier of 100 to OPTIONS values. Review this assumption before supporting instruments or contracts with non-standard multipliers.

**E. Other analytics components**

The shared logical grouping helper should become the common source for logical trade counts wherever appropriate. Other analytics may still count underlying allocation records. Review those components individually rather than changing them all at once.

**F. Grouping fallback behavior**

Continue protecting the fallback behavior for records without a broker order ID. Manual trades and unrelated records must not be merged accidentally.

### 10. Architectural Rules Going Forward

1. An execution is not automatically a logical trade.
2. A FIFO allocation is not automatically a logical trade.
3. `ExecID` and `OrderID` represent different identities and must remain separate.
4. Grouping must be deterministic and account-aware.
5. Manual trades without shared broker identity must remain distinct.
6. Group summaries must reuse existing FIFO allocation P&L and fee data.
7. Logical grouping must not mutate canonical execution or accounting data.
8. Components should reuse the shared logical trade helper rather than implement their own grouping rules.
9. Fix and validate one component at a time.
10. Preserve existing UI design unless a specific UI change is requested.

---

**Current checkpoint:** Logical trade grouping has been introduced, Daily Review count/table grouping has been updated, the drawer now displays aggregated logical trade information, and the parent-to-drawer group integration has been verified. Navigation, review status, notes association, and other analytics remain part of the follow-up work.