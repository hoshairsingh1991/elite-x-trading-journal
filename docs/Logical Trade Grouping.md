# Master Notes — Logical Trade Grouping & Daily Review

**Date:** December 11, 2026
**Area:** Trade data model, IBKR import, Daily Review analytics, trade table, and trade drawer
**Status:** Logical trade grouping implemented across the reviewed Daily Review components. Production build passed after the latest changes. Navigation, review status, notes association, and several analytics consistency questions remain open.

---

## 1. Why Logical Trade Grouping Was Introduced

Daily Review previously counted individual fills or FIFO-generated trade allocations as separate trades.

A single broker order can produce multiple executions, and those executions can subsequently produce multiple FIFO allocations. These records remain valid for execution history and accounting, but should not automatically count as separate trading decisions.

Elite X now distinguishes between:

- **Execution:** An individual fill reported by the broker.
- **FIFO allocation:** A matched trade record produced by the existing allocation/accounting logic.
- **Logical trade:** A grouped representation of allocations belonging to the same underlying broker order.

The objective is to provide meaningful trade counts and analytics without replacing the canonical execution ledger or changing existing FIFO accounting.

## 2. IBKR Broker Order Identity

The IBKR execution import and persistence flow carries broker order identity.

| Field | Meaning |
|---|---|
| `ExecID` | Identifies an individual execution/fill. |
| `OrderID` | Identifies the broker order responsible for the execution. |
| `brokerOrderId` | Elite X normalized representation of the broker order identity. |

The parser maps:

`row.OrderID` → `brokerOrderId`

The execution identifier remains based on `ExecID`.

**Architectural decision:** Do not replace execution identity with broker order identity. One order can generate multiple executions, so both identifiers must remain available.

## 3. Shared Logical Trade Grouping Engine

Shared helper:

`lib/trades/calculateLogicalTradeCount.ts`

Exports:

- `groupTradesByLogicalOrder()`
- `summarizeLogicalTradeGroup()`
- `calculateLogicalTradeCount()`

### Grouping dimensions

Logical grouping uses:

1. Account
2. Open/closed role
3. Broker order ID

The account dimension prevents records from different accounts from being merged solely because their broker order IDs match.

The open/closed role prevents different lifecycle sides from being incorrectly combined.

When a broker order ID is unavailable, the helper falls back to execution identity or trade identity. Manual trades and unrelated records must remain distinct when there is no reliable shared broker identity.

### Shared contract

Logical trade identity must not be independently reconstructed in each component. Components should reuse the shared helper rather than implement their own grouping rules.

## 4. Logical Trade Summary and Accounting Contract

`summarizeLogicalTradeGroup()` produces an aggregate representation using existing FIFO-derived records.

The summary includes:

- Total quantity
- Weighted average entry price
- Weighted average exit price
- Aggregated P&L
- Entry fees and exit fees
- Opened and closed timestamps
- Open/closed state
- Aggregate status

P&L and fees are summed from the existing allocation records. Prices are represented using group-level weighted averages.

**Canonical data rule:** Logical grouping is an analytics and display abstraction. It must not mutate executions, rewrite FIFO allocations, or introduce a competing accounting source of truth.

## 5. Daily Review Parent Integration

File:

`components/dashboard/daily-review/DailyReviewModal.tsx`

The parent uses account-filtered `filteredSelectedTrades` as the source for logical groups.

It derives:

`logicalTradeGroups = groupTradesByLogicalOrder(filteredSelectedTrades)`

The selected group is found by matching the selected trade ID against the group's constituent records.

The selected group is passed to the drawer through:

`logicalTradeGroup={selectedLogicalTradeGroup ?? undefined}`

The group is derived during rendering rather than stored as separate selection state. This avoids duplicated selection state becoming stale when the selected trade or account changes.

### Data passed to Daily Review components

- `DailyReviewKpis` receives closed allocation records for realized P&L/fees and a logical total trade count derived from all filtered trades.
- `DailyReviewTradeActivity` receives all account-filtered trades.
- `DailyReviewInsights` receives all account-filtered trades and performs its own closed/open separation.
- The drawer receives the selected logical trade group.

## 6. Daily Review Logical Analytics — Completed

The following components have been updated to use the shared logical trade grouping helper.

### A. Trading Calendar

The calendar groups the trade records within each date bucket when calculating daily trade counts.

- Daily trade counts use logical groups.
- The total trade KPI uses `calculateLogicalTradeCount(trades)`.
- P&L continues to sum closed trade records only.
- Trading-day presence continues to be based on underlying activity.

**Follow-up:** A logical order whose records span multiple date buckets may be counted in more than one daily bucket, while the overall period count groups the full supplied dataset. Validate this behavior against real cross-day or multi-session records before treating daily and period totals as guaranteed to reconcile.

### B. Daily Review KPIs

File:

`components/dashboard/daily-review/DailyReviewKpis.tsx`

Logical grouping is used for:

- Win/loss classification
- Win rate
- Profit factor
- Average hold time
- Total trade count supplied by the parent

Net P&L and fees remain additive across closed allocation records. Gross P&L remains derived from net P&L plus fees.

The KPI win-rate denominator includes all closed logical trade summaries, including breakeven groups.

### C. Daily Review Trade Activity

File:

`components/dashboard/daily-review/DailyReviewTradeActivity.tsx`

The timeline now creates one activity record per logical trade group.

- Closed logical trades use aggregated P&L.
- Open logical trades display zero realized P&L.
- Timeline position uses the relevant grouped opening or closing timestamp.
- Marker colour, position, and tooltip P&L use the group summary.
- The header count uses the number of logical groups.

**Known limitation:** Groups without a usable timestamp are omitted from the timeline markers, although the header count currently includes all logical groups. The header count and visible marker count can therefore differ when timestamps are missing.

### D. Daily Review Insights

File:

`components/dashboard/daily-review/DailyReviewInsights.tsx`

Realized P&L and fees remain additive across closed allocation records.

Logical trade summaries are used for:

- Win/loss classification
- Symbol performance
- Top Performer
- Biggest Drag
- Average loss
- Largest loss
- Largest-loss multiple
- Most Active Period

Most Active Period groups all selected trades and counts each logical group once, using its opening time where available and a closing-time fallback.

Open trades may contribute to activity timing, but are excluded from realized performance.

**Known consistency issue:** Insights calculates win rate using only classified wins plus losses, excluding breakeven trades from the denominator. Daily Review KPIs includes breakeven logical trades in its closed-trade denominator. Standardize this definition across both components in a future consistency pass.

### E. Daily Review P&L Over Time

File:

`components/dashboard/daily-review/DailyReviewPerformance.tsx`

The cumulative P&L curve now creates one point per closed logical trade.

- Open logical trades are excluded.
- Group P&L is aggregated from existing allocation records.
- Points are sorted by closing timestamp.
- Cumulative P&L advances once per logical trade.
- Existing chart geometry, axes, labels, styling, and currency formatting remain unchanged.

For a logical trade with multiple partial exits, the full aggregated P&L is recognized at the group's latest closing timestamp. It is not distributed across individual exit timestamps.

### F. Daily Review Secondary Metrics

File:

`components/dashboard/daily-review/DailyReviewSecondaryMetrics.tsx`

Logical trade summaries now power:

- Total closed trades
- Best Trade
- Worst Trade
- Average Winner
- Average Loser
- Average P&L per Trade denominator

Net P&L and fees remain additive across closed allocation records.

Average P&L per Trade uses total additive net P&L divided by the closed logical trade count.

Total Volume continues to use the existing quantity aggregation over `activityTrades`, including open and closed activity. It is not a logical trade count.

Fee / Gross P&L is calculated only when gross P&L is positive and net fees are nonnegative:

`(totalFees / grossPnL) * 100`

Best Trade and Worst Trade P&L subtitles now use independent colour styling: green for a winning result, red for a losing result, and grey for breakeven. The ticker symbol remains grey.

### G. Daily Review Breakdown

File:

`components/dashboard/daily-review/DailyReviewBreakdown.tsx`

All four breakdowns now aggregate logical trade summaries:

- By Symbol
- By Account
- By Direction
- By Asset Type

Each logical trade contributes once to its category's trade count and contributes its aggregated P&L once.

Existing behavior is preserved:

- Options are classified as CALL, PUT, or OPTION using the existing contract-key suffix logic.
- Records with missing category values are skipped.
- Rows remain sorted by absolute P&L.
- Expand/collapse behavior and card layout are unchanged.

Category attribution uses the representative trade's category fields.

## 7. Daily Review Table and Trade Drawer

The Daily Review table was previously updated to display grouped logical trades, keeping its representation consistent with the logical trade count.

The drawer accepts:

`logicalTradeGroup?: LogicalTradeGroup`

When a group is provided, it calls `summarizeLogicalTradeGroup(logicalTradeGroup)` and uses the resulting summary instead of relying exclusively on the selected representative FIFO allocation.

The drawer retains fallback behavior when no logical group is supplied.

### Group-aware display values

The drawer derives:

- `displayQuantity`
- `displayEntryPrice`
- `displayExitPrice`
- `displayOpenedAt`
- `displayClosedAt`
- `displayStatus`

The effective open/closed state comes from the group summary when available.

### Position Impact and Financial Summary

Position Impact uses group-level quantity and price values.

Holding time uses grouped opening and closing timestamps.

P&L percentage is recalculated using group-level weighted average entry and exit prices, together with trade side.

### Entry and Exit commissions

The drawer separates entry commission from `entryFees` and exit commission from `exitFees`.

Total commission is derived from those two values. Gross P&L is derived from net P&L plus total commission.

### Timeline

Entry and Exit timeline events use group-level quantities, average prices, values, timestamps, and relevant commissions.

### Current contract multiplier assumption

OPTIONS currently use a contract multiplier of 100 in the drawer. Non-options use a multiplier of 1.

This is an implementation assumption and must be revisited before supporting instruments with different contract multipliers.

### Quantity precision

`formatQuantity()` permits up to 8 fractional digits to avoid rounding fractional quantities to whole numbers.

## 8. Validation and Verification

Previously recorded tests:

- Logical trade grouping tests: 6 tests passed.
- Logical trade summary test passed.
- IBKR CSV parser tests passed.
- Earlier production builds passed after broker order identity and persistence changes.

For the December 11, 2026 analytics migration:

- Production build passed after the Daily Review Insights changes.
- Production build passed after the P&L Over Time changes.
- Production build passed after the Secondary Metrics and subtitle-colour changes.
- Production build passed after the Breakdown changes.

The latest production build was confirmed passing before this note revision.

No new targeted test run for every updated analytics component has been confirmed. Consider adding focused tests for logical group aggregation, breakeven denominator behavior, missing timestamps, and cross-date calendar grouping.

## 9. Remaining Follow-up Items

These are not considered completed.

### A. Previous/Next Navigation

`DailyReviewModal.tsx` navigation was previously based on the underlying filtered trade records.

Determine whether Previous/Next should navigate logical groups instead of individual FIFO allocations. Multiple allocations belonging to one logical trade should not appear as separate navigation steps if the intended experience is logical-trade based.

### B. Review Status Semantics

Review status currently uses entry and exit execution identifiers.

Determine whether review status should apply to an entire logical trade group or remain associated with individual allocation pairs.

### C. Notes Association

Trade notes are currently tracked using trade IDs.

Determine whether notes should remain attached to individual allocation records or become group-aware in the Daily Review experience. Preserve existing notes and associations during any migration.

### D. Win Rate Denominator Consistency

Standardize the win-rate denominator between `DailyReviewKpis` and `DailyReviewInsights`.

Current behavior:
- KPI includes breakeven closed logical trades in the denominator.
- Insights excludes breakeven trades and uses wins plus losses only.

Choose and document one product-wide definition before changing either component.

### E. Calendar Cross-Date Grouping

Validate how logical orders spanning multiple date buckets should be counted in daily calendar totals and period totals.

Do not silently change daily attribution without deciding the intended reporting semantics.

### F. Activity Timeline Missing Timestamps

Decide whether the timeline header should count only groups that produce a visible marker, or whether missing-timestamp groups should be surfaced separately.

### G. Contract Multipliers

Replace the hardcoded OPTIONS multiplier assumption with instrument-specific contract metadata when the supported asset model requires it.

### H. Other Analytics Components

Other analytics outside the reviewed Daily Review components may still count underlying allocation records. Review them individually and adopt logical grouping where the metric is intended to count trading decisions rather than executions or allocations.

### I. Grouping Fallback Behavior

Continue protecting fallback behavior for records without broker order IDs. Manual trades and unrelated records must not be merged accidentally.

## 10. Architectural Rules Going Forward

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
11. Distinguish logical trade counts from execution volume and allocation-based accounting totals.
12. Do not assume that counts or metrics with different date attribution or breakeven policies will reconcile without an explicit shared definition.

---

**Current checkpoint:** Logical trade grouping is now implemented across the reviewed Daily Review analytics surfaces: calendar, KPIs, activity timeline, insights, P&L curve, secondary metrics, and breakdown cards. The table and drawer already support grouped logical trade display. The latest production build passed. Navigation, review status, notes association, win-rate consistency, calendar cross-date behavior, and other follow-up items remain open.