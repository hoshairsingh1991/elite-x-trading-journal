# ELITE X TRADING JOURNAL — PERFORMANCE BREAKDOWN LOGICAL TRADE COUNT UPDATE

**Date:** December 12, 2026
**Status:** Implemented, tests passed, production build passed

---

## 1. PURPOSE OF THIS UPDATE

The Performance Breakdown card previously counted individual FIFO allocation records as separate trades.

This caused inaccurate trade counts when multiple FIFO allocations belonged to the same logical broker order.

Example:

- One BUY order fills two contracts.
- The position is closed through one SELL order.
- FIFO reconstruction produces two allocation records.
- Performance Breakdown previously counted these as two trades.

The intended behavior is to count this activity as one logical trade.

This update corrects trade counting across all three Performance Breakdown views:

1. Mix
2. Weekday
3. Symbol

The existing P&L, commission, and canonical FIFO accounting calculations must remain unchanged.

This is an analytics-layer change, not a canonical trade reconstruction change.

---

## 2. FILES INVOLVED

### Modified

`lib/analytics/performanceBreakdownAnalytics.ts`

Changes:
- Added Performance Breakdown-specific logical trade grouping.
- Added logical completed-trade detection.
- Added logical Win Rate calculation.
- Updated Mix aggregation.
- Updated Weekday aggregation.
- Updated Symbol aggregation.
- Updated the master analytics generator to calculate logical groups once and pass them into the three views.

### Modified

`lib/analytics/performanceBreakdownAnalytics.test.ts`

Changes:
- Preserved the existing signed-commission tests.
- Added eight logical-trade regression tests.

### Imported but not modified

`lib/trades/calculateLogicalTradeCount.ts`

The existing `groupTradesByLogicalOrder()` function is reused as the initial grouping mechanism.

Performance Breakdown applies an additional instrument-level grouping step locally.

### Explicitly unchanged

- `lib/parsers/pairTrades.ts`
- `lib/parsers/ibkrParser.ts`
- `app/dashboard/page.tsx`
- `components/dashboard-v2/PerformanceBreakdownCard.tsx`
- Canonical execution records.
- FIFO reconstruction.
- Dashboard account and date filtering.
- Reporting-currency conversion.

---

## 3. LOGICAL TRADE GROUPING

Performance Breakdown now uses two levels of grouping.

### Level 1 — Existing logical order grouping

The existing `groupTradesByLogicalOrder()` helper groups records using its established identity rules:

- Brokerage account.
- Open or closed role.
- Broker order ID.

When a broker order ID is unavailable, the existing helper uses execution identity or trade identity as its fallback.

### Level 2 — Instrument separation

After the initial grouping, Performance Breakdown separates records by normalized `contractKey`.

The instrument identity is:

`contractKey.trim().toUpperCase()`

When a contract key is missing, the individual trade ID is used instead.

The effective grouping identity for broker-order records is:

`Account + Open/Closed Role + Broker Order ID + Contract Identity`

This prevents different option contracts from being combined merely because they share an IBKR OrderID.

### Expected behavior

| Scenario | Expected logical trades |
|---|---:|
| Multiple FIFO allocations, same account, order and contract | 1 |
| Separate closing orders | Separate trades |
| Same order ID, different option contracts | Separate trades |
| Same order ID, different brokerage accounts | Separate trades |
| Multiple open allocations from the same opening order and contract | 1 |
| Legacy trades without executions | Individually counted |
| Manual trades with separate execution identities | Separately counted |

Important:

The grouping operation is used for analytics. It does not modify or reconstruct canonical executions.

---

## 4. TWO DISTINCT DATA REPRESENTATIONS

The analytics now maintains two representations for different purposes.

### A. Logical Trade Groups

Used for:
- Trade counts.
- Completed logical trade counts.
- Win Rate.

Each group contains:
- A unique grouping key.
- Its constituent original Trade records.
- A representative Trade record.

### B. Original FIFO Allocation Records

Used for:
- Net P&L.
- Commission aggregation.
- Weekday financial attribution.

The original records remain the source of accounting values.

The analytics does not recalculate entry or exit prices, reconstruct FIFO matching, or independently deduct commissions.

This separation is critical.

**Logical grouping changes the counting unit, not the accounting source of truth.**

---

## 5. COMPLETED LOGICAL TRADE RULE

A logical group is considered completed when:

1. It contains at least one Trade record.
2. Every constituent record satisfies the existing `isCompletedTrade()` function.

The existing completion rule remains:

- `isOpen` must be false.
- Status must be `WIN`, `LOSS`, or `BREAKEVEN`.

Open logical groups are excluded from completed-trade calculations.

No change was made to the existing canonical trade lifecycle or status definitions.

---

## 6. LOGICAL WIN RATE

Win Rate now uses completed logical trades rather than individual FIFO allocation records.

Formula:

`Win Rate = Winning Logical Trades ÷ Completed Logical Trades × 100`

A logical trade's outcome is determined using the aggregate P&L of its constituent completed records.

Classification:

- Aggregate P&L greater than zero: WIN.
- Aggregate P&L less than zero: LOSS.
- Aggregate P&L equal to zero: BREAKEVEN.

The result is rounded to one decimal place.

If there are no completed logical trades, Win Rate returns zero.

### Example

One logical trade has two FIFO allocations:

| Allocation | P&L |
|---|---:|
| Allocation 1 | +$100 |
| Allocation 2 | -$40 |
| **Combined logical trade** | **+$60** |

The result is:
- Logical completed trades: 1
- Winning logical trades: 1
- Win Rate: 100%

The two allocation records do not independently count as one win and one loss.

---

## 7. MIX VIEW — UPDATED BEHAVIOR

Mix now uses logical groups for trade counts and Win Rate.

### Trade counts

- Left and right counts represent logical trades.
- Open and completed logical trades are included.
- Completed logical trade count fields are also maintained.

### Win Rate

Uses completed logical groups and their aggregate P&L.

### P&L

Unchanged.

P&L continues to sum the existing completed FIFO allocation records.

### Commissions

Unchanged.

Commissions continue to sum all original allocation records in the relevant category, including open positions.

### Classification

Existing classification remains in place:
- Stocks.
- Options.
- Crypto.
- Forex.
- Futures.
- Other.
- Man. Opt.
- Opt. Other.

Different option contracts remain separate before Mix classification.

The representative Trade supplies the classification metadata.

Existing CALL/PUT and LONG/SHORT behavior is preserved.

---

## 8. WEEKDAY VIEW — UPDATED BEHAVIOR

Weekday now separates logical trade attribution from financial allocation attribution.

This distinction prevents logical grouping from changing the original daily P&L and commission distribution.

### A. Logical trade count

A completed logical trade is counted once.

Its weekday is determined from the latest valid `trade.date` among its constituent allocation records.

For a reconstructed completed trade, these dates represent closing dates.

### B. Net P&L

Each original FIFO allocation remains attributed to its own `trade.date`.

P&L is summed using the original allocation records for that weekday.

No allocation P&L is moved to another weekday because of logical grouping.

### C. Commissions

Each original allocation's fees remain attributed to its own `trade.date`.

Commissions are summed using the original allocation records for that weekday.

### D. Win Rate

Uses completed logical groups attributed to their latest closing weekday.

### Example — Multi-day closing order

One broker closing order has two FIFO allocation records:

| Allocation | Closing weekday | P&L | Commission |
|---|---|---:|---:|
| Allocation 1 | Monday | +$60 | $0.50 |
| Allocation 2 | Tuesday | +$40 | $0.50 |
| **Total** | | **+$100** | **$1.00** |

Expected Weekday output:

| Weekday | Trade count | P&L | Commission |
|---|---:|---:|---:|
| Monday | 0 | +$60 | $0.50 |
| Tuesday | 1 | +$40 | $0.50 |

The logical trade is counted once on Tuesday because Tuesday is its latest closing date.

Monday retains its original allocation P&L and commission.

### Weekend handling

Saturday and Sunday are included when either:
- At least one completed logical trade is attributed to that day; or
- At least one financial allocation has its original date on that day.

Monday through Friday remain displayed regardless of activity.

Invalid allocation dates are skipped for financial weekday attribution. Invalid logical dates are excluded from logical weekday counts.

---

## 9. SYMBOL VIEW — UPDATED BEHAVIOR

Symbol rows are still grouped using normalized tickers:

- Trim whitespace.
- Convert to uppercase.
- Use `UNKNOWN` when empty.

### Trade counts

Count logical trades, including open positions.

### Win Rate

Calculate using completed logical groups.

### P&L

Unchanged.

Sum completed P&L from original FIFO allocation records.

### Commissions

Unchanged.

Sum fees from all original allocation records, including open positions.

### Asset label and sorting

Existing asset classification remains unchanged.

Rows continue to sort by:
1. Logical trade count descending.
2. Symbol alphabetically when counts are equal.

---

## 10. FINAL METRIC POPULATION MATRIX

| View | Trades | Net P&L | Win Rate | Commissions |
|---|---|---|---|---|
| Mix | Logical trades, open + completed | Original completed allocations | Completed logical trades | Original allocations, open + completed |
| Weekday | Completed logical trades | Original allocations by closing date | Completed logical trades by latest closing weekday | Original completed allocations by closing date |
| Symbol | Logical trades, open + completed | Original completed allocations | Completed logical trades | Original allocations, open + completed |

The different metric populations are intentional.

Do not assume that trade counts, P&L, Win Rate, and commissions use the same underlying record population.

---

## 11. TEST COVERAGE

File:

`lib/analytics/performanceBreakdownAnalytics.test.ts`

The original three signed-commission tests were preserved.

Eight additional logical-trade tests were added.

### Existing signed-commission tests

1. Correct gross P&L when commission credits exceed expenses.
2. Correct gross P&L when commission expenses exceed credits.
3. Exclude open-position commissions from realized commissions.

### New logical-trade tests

1. Multiple FIFO allocations from the same closing order count once across all views.
2. Separately submitted closing orders count separately.
3. Different option contracts sharing the same order ID remain separate.
4. Identical order IDs across different accounts remain separate.
5. Open allocations count logically in Mix and Symbol but not Weekday.
6. Win Rate uses aggregate logical trade P&L.
7. Multi-day allocations preserve their original weekday P&L and commission attribution while the logical count is assigned to the latest closing weekday.
8. Legacy trades without executions remain individually counted.

### Test execution

Command:

`npx vitest run lib/analytics/performanceBreakdownAnalytics.test.ts`

Result:

- Test files: 1 passed.
- Total tests: 11 passed.
- Failed tests: 0.

All tests passed.

---

## 12. PRODUCTION BUILD VALIDATION

Command:

`npm run build`

Result:

**Passed.**

The updated implementation passed the production build after the targeted test suite passed.

No changes were required to the dashboard or Performance Breakdown card component.

---

## 13. FINAL IMPLEMENTATION STATUS

Completed:

- Logical trade grouping integrated into Performance Breakdown.
- Instrument-level separation added for different contracts.
- Mix counts corrected.
- Weekday counts corrected.
- Symbol counts corrected.
- Win Rate based on aggregate logical trade outcomes.
- Original weekday P&L attribution preserved.
- Original weekday commission attribution preserved.
- Existing P&L and commission calculations preserved.
- Signed-commission tests retained.
- Eight logical-trade regression tests added.
- All 11 targeted tests passed.
- Production build passed.

Not changed:

- Canonical execution records.
- FIFO reconstruction.
- Broker CSV parsing.
- Dashboard filtering.
- FX conversion.
- Performance Breakdown UI or styling.
- Existing legacy summary calculations.

### Important implementation boundary

This update corrects Performance Breakdown's counting and Win Rate semantics.

It does not attempt to change the definition of a canonical Trade, modify broker execution pairing, or introduce strategy-level combo trade counting.

Multi-leg option contracts are treated as separate instrument-level logical trades in this card.

---

## 14. FUTURE MAINTENANCE RULES

When modifying Performance Breakdown:

1. Logical trade groups remain the counting source.
2. Original FIFO allocation records remain the accounting source.
3. Never sum logical group P&L and original allocation P&L together.
4. Never subtract commissions again from canonical P&L without verifying the upstream accounting convention.
5. Preserve original allocation dates for Weekday financial attribution.
6. Use the latest closing date for Weekday logical trade counts and Win Rate.
7. Preserve different contract identities within shared broker orders.
8. Preserve account isolation during analytics grouping.
9. Keep open-position population rules consistent across views.
10. Add regression tests whenever grouping identity, completion criteria, or metric populations change.

**Core principle: Performance Breakdown counts logical trades but continues to calculate financial performance from the existing canonical FIFO allocation records.**