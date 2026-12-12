# Master Handoff — Logical Trade Grouping Across Daily Review & Trade History

**Project:** Elite X Trading Journal  
**Last updated:** December 12, 2026  
**Area:** IBKR execution identity, logical trade grouping, Daily Review analytics, Trade History table, and demo Trade History route  
**Overall status:** Logical grouping is implemented in the reviewed Daily Review and Trade History surfaces. The December 12 production build passed. Several explicitly documented edge cases and follow-up items remain unverified.

---

# PART 1 — READ THIS FIRST: PROJECT CONTEXT AND SCOPE RULES

## 1. Why This Document Exists

This document is the handoff for future development work involving logical trade grouping.

A new chat must understand:

- What problem we were solving.
- What a logical trade means in Elite X.
- Which files contain the shared grouping logic.
- Which files have already been changed.
- What is already completed and must not be unnecessarily redone.
- How to identify the actual source of a grouping or trade-count problem.
- Which changes could affect multiple parts of the application.
- Which known edge cases require separate investigation.

**Do not start by changing code. First identify which application surface and data layer are involved.**

The logical grouping work touches more than one area of Elite X. However, those areas do not all have the same responsibilities.

The three important boundaries are:

| Area | Responsibility | Current status |
|---|---|---|
| Shared logical grouping engine | Defines logical trade identity and aggregate summaries | Implemented |
| Daily Review | Uses logical groups for daily analytics, tables, activity, and drawer display | Implemented; separate follow-ups remain |
| Trade History | Displays one consolidated row per logical trade group | Implemented; separate edge-case verification remains |

These areas share the grouping helper, but they are not interchangeable.

### Critical scope instruction

When the user asks about **Trade History**, work on the Trade History implementation only.

Do not start changing Dashboard, Daily Review, the shared grouping helper, FIFO pairing, parser logic, or database persistence unless evidence identifies one of those layers as the source of the specific problem.

When the user asks about **Daily Review**, use the Daily Review sections of this document.

When the user reports a general logical trade-count discrepancy, identify which surface displays the incorrect count before deciding which component needs investigation.

**Never assume that a problem in one table means the shared grouping engine is wrong.**

---

## 2. What the User Originally Wanted

The original issue was an incorrect interpretation of trade count.

A single broker order can generate multiple executions. Those executions can subsequently produce multiple FIFO-derived trade records.

For example:

- One order buys two option contracts.
- IBKR reports the executions associated with the order.
- Elite X reconstructs the executions through the existing FIFO pairing process.
- The resulting data may contain multiple trade allocation records.
- The application previously counted those records individually.

The user wanted Elite X to recognize the underlying trading action rather than treating every resulting allocation as a separate trading decision.

The intended behavior is:

**One broker order should produce one logical trade representation when its associated records belong to the same account, lifecycle role, and broker order identity.**

Separate orders must remain separate logical trades.

This distinction is especially important when a position has multiple partial exits.

For example, if an opening order is followed by three separate closing orders, the three distinct exit orders should not automatically become one logical trade simply because they closed the same position.

The system must distinguish the identity of the underlying order from the identity of the overall position lifecycle.

---

## 3. Important Distinction: Execution, FIFO Allocation, and Logical Trade

Elite X uses three separate concepts.

| Concept | Definition | Role |
|---|---|---|
| Execution | Individual fill reported by IBKR | Canonical broker activity |
| FIFO allocation | Trade record produced by the existing pairing and accounting process | Accounting and reconstruction |
| Logical trade | Derived grouping of related FIFO allocations | Display and analytics |

These concepts must not be conflated.

A logical trade is not a new canonical database record.

A logical trade is not a replacement for an execution.

A logical trade is not a reason to rewrite FIFO pairing.

The purpose is to improve trade representation and counting without changing the underlying accounting model.

---

# PART 2 — CANONICAL DATA ARCHITECTURE

## 4. Existing Execution Data Flow

The canonical trading data flow remains:

```text
IBKR Flex Query
      |
      v
IBKR Parser
      |
      v
NormalizedExecution[]
      |
      v
Supabase Execution Persistence
      |
      v
loadExecutionsFromSupabase()
      |
      v
pairTrades()
      |
      v
FIFO-Derived Trade[]
      |
      v
Logical Trade Grouping
      |
      v
Analytics / Daily Review / Trade History
```

The established architecture is:

1. IBKR Flex supplies broker execution information.
2. The parser converts broker rows into normalized executions.
3. Executions are persisted in Supabase.
4. Elite X loads the persisted execution records.
5. `pairTrades()` deterministically reconstructs trade records from executions.
6. Analytics and UI components derive their presentation data from those reconstructed records.

### Canonical rules

- Executions remain the source of truth.
- Trade records remain derived state.
- Do not persist logical groups as canonical trading records.
- Do not mutate the underlying FIFO-derived trade records to display aggregated values.
- Do not create a new independent P&L calculation model.
- Preserve deterministic reconstruction.
- Keep accounting values tied to the existing execution and FIFO data.

**Any future implementation must preserve this architecture unless the user explicitly authorizes an architectural change.**

---

## 5. IBKR Execution Identity and Order Identity

The IBKR integration carries two distinct identifiers.

| Broker field | Normalized field | Meaning |
|---|---|---|
| `ExecID` | `brokerExecutionId` | Individual execution/fill identity |
| `OrderID` | `brokerOrderId` | Broker order identity |

The parser maps:

```ts
row.ExecID -> brokerExecutionId;
row.OrderID -> brokerOrderId;
```

The persistence layer stores broker order identity through the `broker_order_id` field.

### Why both identifiers must remain

An order can produce multiple executions.

Therefore:

- `brokerExecutionId` identifies the individual fill.
- `brokerOrderId` identifies the order responsible for that fill.

**Never replace execution identity with order identity.**

The grouping system needs broker order identity, while the canonical execution ledger still needs unique execution identity.

### Historical data warning

Older persisted executions may not have `broker_order_id` populated if they were imported before the order-identity integration.

A historical record without broker order identity may therefore fall back to execution or trade identity and remain separate from records that would otherwise have been grouped.

When investigating a historical grouping discrepancy, inspect the actual stored data before assuming the grouping helper is incorrect.

---

# PART 3 — SHARED LOGICAL GROUPING ENGINE

## 6. Shared Helper

**File:**

```text
lib/trades/calculateLogicalTradeCount.ts
```

Exports:

```ts
groupTradesByLogicalOrder()
summarizeLogicalTradeGroup()
calculateLogicalTradeCount()
```

This is the shared implementation of logical trade identity and logical trade summaries.

The production pages and analytics components should reuse this helper.

Do not recreate logical grouping inside individual pages or tables.

## 7. Current Grouping Dimensions

The established grouping dimensions are:

1. Account
2. Open/closed role
3. Broker order ID

### Account

The account dimension prevents broker orders from separate accounts from being merged just because their order identifiers match.

### Open/closed role

The open/closed role prevents different lifecycle sides from being combined incorrectly.

### Broker order ID

The broker order ID identifies the underlying order used for grouping.

### Fallback identity

When broker order identity is unavailable, the existing helper falls back to execution identity or trade identity.

This protects manual trades and unrelated records from being merged based only on similar symbols, prices, quantities, or timestamps.

### Relevant execution selection

The helper uses:

- The first execution for an open trade.
- The last execution for a closed trade.

The relevant execution supplies the broker order identity used by the current grouping implementation.

### Important limitation

The documented grouping dimensions do not currently include `contractKey`.

This is a known verification item for multi-leg options orders.

Do not assume that every broker order always represents only one contract. Test the actual or synthetic multi-leg scenario before changing the shared grouping key.

Any change to this helper can affect both Daily Review and Trade History.

**A helper change is an application-wide change, not a local Trade History fix.**

## 8. Logical Summary Contract

Function:

```ts
summarizeLogicalTradeGroup()
```

The helper returns an aggregate representation based on existing FIFO-derived records.

The summary includes:

- Total quantity
- Weighted average entry price
- Weighted average exit price
- Aggregated P&L
- Entry fees
- Exit fees
- Total fees
- Opening timestamp
- Closing timestamp
- Open/closed state
- Aggregate trade status

### Accounting behavior

P&L and fees are summed from the underlying allocation records.

Entry and exit prices are represented using group-level weighted averages.

The summary must not create a separate accounting source of truth.

### Non-negotiable rule

Logical grouping is a derived analytics and presentation abstraction.

It must not:

- Mutate executions.
- Rewrite FIFO allocations.
- Change `pairTrades()`.
- Replace canonical execution records.
- Independently reconstruct P&L.
- Persist aggregate display objects as canonical trading records.

---

# PART 4 — DAILY REVIEW IMPLEMENTATION

## 9. Daily Review Scope and Status

Daily Review logical grouping was implemented before the December 12 Trade History table work.

The reviewed Daily Review components already use the shared helper.

**Do not redo this work when the user is asking about Trade History.**

Daily Review has separate known follow-up items. They are not automatic reasons to change the Trade History table.

## 10. Daily Review Parent Integration

**File:**

```text
components/dashboard/daily-review/DailyReviewModal.tsx
```

The parent derives logical groups from account-filtered records:

```ts
logicalTradeGroups =
  groupTradesByLogicalOrder(filteredSelectedTrades);
```

The selected logical group is found by matching the selected trade ID against the group's constituent records.

It is passed to the drawer through:

```tsx
logicalTradeGroup={
  selectedLogicalTradeGroup ?? undefined
}
```

The selected group is derived during rendering instead of being maintained as independent selection state.

This avoids duplicated selection state becoming stale when the selected trade or account changes.

The parent distributes data as follows:

- `DailyReviewKpis` receives closed allocation records for realized P&L and fees, plus a logical total trade count.
- `DailyReviewTradeActivity` receives all account-filtered trades.
- `DailyReviewInsights` receives all account-filtered trades and handles its own open/closed separation.
- The drawer receives the selected logical trade group.

## 11. Daily Review Analytics — Completed Components

### A. Trading Calendar

The calendar groups records within each date bucket when calculating daily trade counts.

- Daily trade counts use logical groups.
- The total trade KPI uses `calculateLogicalTradeCount(trades)`.
- P&L continues to sum closed trade records only.
- Trading-day presence continues to be based on underlying activity.

**Known follow-up:** A logical order spanning multiple date buckets may be counted in more than one daily bucket while the overall period count groups the full supplied dataset. Validate cross-day behavior before assuming daily and period totals will always reconcile.

### B. Daily Review KPIs

**File:**

```text
components/dashboard/daily-review/DailyReviewKpis.tsx
```

Logical grouping is used for:

- Win/loss classification
- Win rate
- Profit factor
- Average hold time
- Total trade count supplied by the parent

Net P&L and fees remain additive across closed allocation records.

Gross P&L remains derived from net P&L plus fees.

The current KPI win-rate denominator includes all closed logical trade summaries, including breakeven groups.

### C. Daily Review Trade Activity

**File:**

```text
components/dashboard/daily-review/DailyReviewTradeActivity.tsx
```

The activity timeline creates one activity record per logical group.

- Closed groups use aggregated P&L.
- Open groups display zero realized P&L.
- Timeline position uses the relevant grouped opening or closing timestamp.
- Marker colour, position, and tooltip P&L use the group summary.
- Header count uses the number of logical groups.

**Known limitation:** Groups without a usable timestamp are omitted from visible timeline markers, although the header count includes all logical groups. The header and visible marker count can therefore differ.

### D. Daily Review Insights

**File:**

```text
components/dashboard/daily-review/DailyReviewInsights.tsx
```

Realized P&L and fees remain additive across closed allocation records.

Logical summaries are used for:

- Win/loss classification
- Symbol performance
- Top Performer
- Biggest Drag
- Average loss
- Largest loss
- Largest-loss multiple
- Most Active Period

Most Active Period groups selected trades and counts each logical group once, using opening time where available and closing time as a fallback.

Open trades may contribute to activity timing but are excluded from realized performance.

**Known consistency issue:** Insights calculates win rate using only classified wins plus losses, excluding breakeven trades. Daily Review KPIs includes breakeven groups in its denominator.

These definitions need a separate product decision before either component is changed.

### E. Daily Review P&L Over Time

**File:**

```text
components/dashboard/daily-review/DailyReviewPerformance.tsx
```

The cumulative P&L curve creates one point per closed logical trade.

- Open groups are excluded.
- Group P&L comes from the summary.
- Points are sorted by closing timestamp.
- Cumulative P&L advances once per logical trade.
- Existing chart layout, axes, labels, geometry, styling, and currency formatting remain unchanged.

For multiple partial exits, the full aggregate P&L is recognized at the group's latest closing timestamp. It is not distributed over the individual exit timestamps.

### F. Daily Review Secondary Metrics

**File:**

```text
components/dashboard/daily-review/DailyReviewSecondaryMetrics.tsx
```

Logical summaries power:

- Total closed trades
- Best Trade
- Worst Trade
- Average Winner
- Average Loser
- Average P&L per Trade denominator

Net P&L and fees remain additive across closed allocations.

Average P&L per Trade uses additive net P&L divided by closed logical trade count.

Total Volume continues to use the existing quantity aggregation over `activityTrades`, including open and closed activity. It is not a logical trade count.

Fee / Gross P&L is calculated only when gross P&L is positive and net fees are nonnegative:

```text
(totalFees / grossPnL) * 100
```

Best Trade and Worst Trade P&L subtitles use independent result colours:

- Green for winning results.
- Red for losing results.
- Grey for breakeven.

Ticker symbols remain grey.

### G. Daily Review Breakdown

**File:**

```text
components/dashboard/daily-review/DailyReviewBreakdown.tsx
```

All four breakdowns aggregate logical trade summaries:

- By Symbol
- By Account
- By Direction
- By Asset Type

Each logical trade contributes once to its category's trade count and contributes aggregate P&L once.

Existing behavior remains:

- Options are classified as CALL, PUT, or OPTION using contract-key suffix logic.
- Records with missing category values are skipped.
- Rows remain sorted by absolute P&L.
- Expand/collapse behavior and card layout remain unchanged.
- Category attribution uses representative trade metadata.

## 12. Daily Review Table and Drawer

The Daily Review table displays grouped logical trades, keeping its representation consistent with the logical trade count.

The drawer accepts:

```ts
logicalTradeGroup?: LogicalTradeGroup;
```

When a group is supplied, it calls:

```ts
summarizeLogicalTradeGroup(logicalTradeGroup)
```

It uses the summary instead of relying exclusively on the selected representative FIFO allocation.

The drawer retains fallback behavior when no group is supplied.

### Group-aware display values

The drawer derives:

- `displayQuantity`
- `displayEntryPrice`
- `displayExitPrice`
- `displayOpenedAt`
- `displayClosedAt`
- `displayStatus`

Effective open/closed state comes from the group summary when available.

### Position Impact and Financial Summary

Position Impact uses group-level quantity and price values.

Holding time uses grouped opening and closing timestamps.

P&L percentage uses group-level weighted average entry and exit prices together with trade side.

### Commissions

Entry commission comes from `entryFees`.

Exit commission comes from `exitFees`.

Total commission is derived from these values.

Gross P&L is derived from net P&L plus total commission.

### Timeline

Entry and Exit timeline events use group-level quantities, average prices, values, timestamps, and relevant commissions.

### Existing implementation assumptions

- OPTIONS currently use a contract multiplier of 100 in the drawer.
- Non-options use a multiplier of 1.
- `formatQuantity()` permits up to 8 fractional digits.

The hardcoded OPTIONS multiplier must be revisited before broader support for instruments with different contract multipliers.

## 13. Daily Review Remaining Follow-ups

These items are not considered completed.

| Item | File / area | Required future decision |
|---|---|---|
| Previous/Next navigation | `DailyReviewModal.tsx` | Should navigation move between logical groups rather than FIFO allocations? |
| Review status | Review status handling | Should status apply to a whole logical group or individual allocation pairs? |
| Notes association | Trade notes | Should notes remain tied to trade IDs or become group-aware? Preserve existing notes during any migration. |
| Win-rate denominator | KPIs and Insights | Standardize breakeven treatment. |
| Calendar cross-date behavior | Trading Calendar | Decide date attribution for groups spanning multiple dates. |
| Timeline missing timestamps | Trade Activity | Decide whether header count should match visible markers or missing-timestamp groups should be surfaced separately. |
| Contract multipliers | Drawer | Replace the hardcoded assumption with instrument-specific metadata when required. |
| Other analytics | Other analytics surfaces | Review individual metrics to determine whether they count executions, allocations, or logical trades. |
| Fallback identity | Shared helper | Continue protecting records without broker order IDs from accidental merging. |

Do not treat these follow-ups as authorization to change Daily Review when the user is asking about Trade History.

---

# PART 5 — TRADE HISTORY IMPLEMENTATION

## 14. Trade History Scope and Status

**Trade History work completed:** December 12, 2026.

The Trade History table was the remaining application surface after the earlier Dashboard and Daily Review grouping work.

The goal was to make the Trade History table show one row per logical trade group instead of one row per individual FIFO-derived allocation.

The implementation has been updated in:

```text
app/trades/page.tsx
components/trades/TradesTable.tsx
app/demo/trades/page.tsx
```

The shared grouping helper was reused.

**No changes to the shared grouping rules were required for the Trade History table integration.**

The final December 12 production build passed after the demo route was updated.

## 15. Main Trade History Page

**File:**

```text
app/trades/page.tsx
```

### 15.1 Underlying trade loading

The page loads persisted executions:

```ts
const storedExecutions =
  await loadExecutionsFromSupabase();
```

It reconstructs trades:

```ts
const rebuiltTrades =
  pairTrades(storedExecutions);
```

It also loads legacy manual trades:

```ts
const manualTrades = loadTrades();

const filteredManualTrades =
  manualTrades.filter(
    (trade) => !trade.contractKey
  );
```

The page combines reconstructed trades and legacy manual trades:

```ts
setTrades([
  ...rebuiltTrades,
  ...filteredManualTrades,
]);
```

The `trades` state remains the underlying raw render-layer trade dataset.

Do not replace this state with logical groups.

### 15.2 Critical rule: group before filtering

The page derives:

```ts
const logicalGroups =
  groupTradesByLogicalOrder(trades);
```

It then applies filters to the complete logical groups.

The resulting memoized collection is:

```ts
filteredLogicalTradeGroups
```

The correct processing order is:

```text
trades
  |
  v
groupTradesByLogicalOrder()
  |
  v
logical groups
  |
  v
apply filters to complete groups
  |
  v
filteredLogicalTradeGroups
  |
  v
TradesTable
```

**Never filter individual allocations before grouping.**

Filtering first can remove constituent records and produce incorrect group quantities, weighted prices, P&L, commissions, timestamps, status, and counts.

### 15.3 Main-page filters

The current production implementation applies the following group-level filters.

**Search**

Search is evaluated across all constituent trades in the group using:

- Ticker
- Account
- Date
- Asset type

A group is retained when any constituent trade matches.

**Account**

A group is retained if any constituent trade matches the selected account.

**Status**

Status is evaluated from:

```ts
summary.status
```

The special `EXPIRED_WORTHLESS` condition is also preserved.

It checks an options group with:

- Aggregate exit price equal to zero.
- Aggregate status equal to LOSS.

**Side / option type**

The production implementation supports:

- LONG
- SHORT
- CALL
- PUT

LONG and SHORT apply to non-options.

CALL and PUT use the representative trade's `contractKey` suffix:

```text
_C -> CALL
_P -> PUT
```

**Asset type**

Asset type filtering uses the representative trade's asset type.

**Date range**

The main page uses the logical group's activity date:

- Closed group: latest closing timestamp.
- Open group: opening timestamp.

It uses `getLocalDateKey()` to normalize timestamp values into a local calendar date while preserving date-only values.

From-date and to-date comparisons are inclusive.

### 15.4 Header count

The main Trade History header uses:

```tsx
{filteredLogicalTradeGroups.length}
```

It must not use:

```tsx
trades.length
```

The header and table must use the same logical group collection.

### 15.5 Toolbar

`TradesToolbar` intentionally continues receiving:

```tsx
<TradesToolbar
  trades={trades}
  ...
/>
```

The toolbar uses the underlying trade dataset for its controls and filter options.

Do not replace its `trades` prop with logical groups just because the table now uses logical groups.

### 15.6 Table invocation

The verified production page invocation is:

```tsx
<TradesTable
  logicalTradeGroups={filteredLogicalTradeGroups}
  allTrades={trades}
  onSelectTrade={handleSelectTrade}
  brokerConnections={brokerConnections}
/>
```

This is the expected current prop contract for the main Trade History page.

---

## 16. Trade History Table

**File:**

```text
components/trades/TradesTable.tsx
```

### 16.1 Current component interface

The table no longer accepts the old `trades` and `tradeCount` props.

Current interface:

```ts
interface TradesTableProps {
  logicalTradeGroups: LogicalTradeGroup[];
  allTrades?: Trade[];
  onSelectTrade: (trade: Trade) => void;
  brokerConnections: BrokerConnection[];
}
```

The component signature is:

```tsx
export default function TradesTable({
  logicalTradeGroups,
  allTrades = [],
  onSelectTrade,
  brokerConnections,
}: TradesTableProps)
```

Important:

- `logicalTradeGroups` is required.
- `allTrades` is optional.
- The old `trades` prop is no longer supported.
- The old `tradeCount` prop is no longer supported.
- Trade count is derived internally from logical rows.

### 16.2 Logical row model

The table uses:

```ts
interface LogicalTradeTableRow {
  group: LogicalTradeGroup;
  trade: Trade;
  summary: LogicalTradeSummary;
  activityTimestamp: number;
}
```

Each row retains the group, the representative original trade, its summary, and the activity timestamp.

### 16.3 Sorting

The table builds one row per logical group.

It uses:

- Group opening timestamp for an open group.
- Group closing timestamp for a closed group.
- Representative trade date fields as fallback values.

Rows are sorted newest activity to oldest activity.

### 16.4 Pagination

Pagination operates on logical rows, not raw trade records.

Current page size:

```ts
const TRADES_PER_PAGE = 50;
```

Total pages and displayed result counts are based on:

```ts
sortedLogicalTradeRows.length
```

If filtering reduces the total page count below the current page, the table resets to page one.

Stable row key:

```tsx
key={group.key}
```

### 16.5 Presentation-only aggregation

For each row, the component constructs:

```ts
const displayTrade = {
  ...trade,
  quantity: summary.quantity,
  entryPrice: summary.entryPrice,
  exitPrice: summary.exitPrice,
  pnl: summary.pnl,
  fees: summary.fees,
  entryFees: summary.entryFees,
  exitFees: summary.exitFees,
  openedAt: summary.openedAt,
  closedAt: summary.closedAt,
  isOpen: summary.isOpen,
  status: summary.status,
};
```

This creates a display object by overlaying aggregate values on a copy of the representative trade.

The original `trade` remains available for metadata, selection, and current editing behavior.

Do not persist `displayTrade`.

Do not use it as a substitute for canonical trade or execution records.

### 16.6 Which table columns use the summary?

| Column | Data source |
|---|---|
| Symbol | Representative trade |
| Open Date | Summary opening timestamp |
| Close Date | Summary closing timestamp |
| Holding | Summary opening/closing timestamps |
| Account | Representative trade |
| Type | Representative trade |
| Side | Representative trade |
| Entry | Summary weighted average entry |
| Exit | Summary weighted average exit |
| Qty | Summary total quantity |
| Net P&L | Summary aggregated P&L |
| Commission | Summary aggregated fees |
| Result | Summary status |
| Status | Summary open/closed state |

The distinction between representative metadata and aggregate financial values must be preserved.

### 16.7 Table display behavior

The existing table layout and visual design were preserved.

Important display rules:

- Open groups display an em dash for realized P&L.
- Closed groups display aggregated P&L.
- Fees are displayed using fee currency, falling back to trade currency.
- Zero exit price with LOSS status is displayed as `Expired Worthless`.
- Holding duration retains the existing exact-timestamp and date-only fallback behavior.
- Open positions retain their live status indicator.
- Sorting and pagination count logical rows.

### 16.8 Selection behavior

The table keeps the original representative trade for existing interaction behavior.

The existing selection handler only forwards records whose `contractKey` begins with:

```text
MANUAL-
```

The table does not use the aggregate `displayTrade` as the selection source.

Preserve this existing behavior unless the user explicitly asks to change manual/broker trade selection behavior.

### 16.9 Editing behavior

The manual edit button uses:

```ts
setEditingTrade(trade);
```

It passes the representative original trade to the existing `EditTradeModal`.

This implementation does not introduce group-wide editing.

Do not assume editing one representative record edits every member of the logical group.

If future requirements call for group-wide editing or deletion, define the operation against the underlying records explicitly. Do not pass presentation-only aggregate values into persistence operations.

### 16.10 Optional `allTrades` and lifecycle lock

The table uses `allTrades` for the existing manual lifecycle sibling check.

The main production page passes the full collection:

```tsx
allTrades={trades}
```

The prop is optional and defaults to:

```ts
allTrades = []
```

When the array is empty, the lifecycle sibling check cannot inspect other records.

This matters for the demo route.

---

## 17. Demo Trade History Route

**File:**

```text
app/demo/trades/page.tsx
```

The demo page was updated because it still used the previous `TradesTable` prop contract.

### Old contract — incorrect

```tsx
<TradesTable
  trades={filteredTrades}
  tradeCount={filteredTrades.length}
  ...
/>
```

These props no longer exist in `TradesTableProps`.

### Current contract

The demo page imports:

```ts
import {
  groupTradesByLogicalOrder,
  summarizeLogicalTradeGroup,
} from "@/lib/trades/calculateLogicalTradeCount";
```

It groups the complete dataset first:

```ts
const logicalGroups =
  groupTradesByLogicalOrder(DEMO_TRADES);
```

It applies filters to complete groups and derives:

```ts
filteredLogicalTradeGroups
```

The demo header count uses:

```tsx
{filteredLogicalTradeGroups.length}
```

The demo table invocation uses:

```tsx
<TradesTable
  logicalTradeGroups={filteredLogicalTradeGroups}
  onSelectTrade={(trade) => {
    setSelectedTrade(trade);
    setIsModalOpen(true);
  }}
  brokerConnections={[
    {
      broker_account_id: "master-01",
      account_alias: "Master Trading",
    },
    {
      broker_account_id: "growth-01",
      account_alias: "Options Growth",
    },
    {
      broker_account_id: "cad-01",
      account_alias: "Secondary CAD",
    },
  ]}
/>
```

### Demo-specific differences

- The toolbar continues receiving `DEMO_TRADES`.
- The demo route currently omits `allTrades`.
- The optional prop therefore defaults to an empty array.
- The demo route has simpler filtering than production.
- It does not fully mirror the production expired-worthless filter, CALL/PUT filtering, and local-time date normalization.

If demo lifecycle-lock behavior must match production, pass:

```tsx
allTrades={DEMO_TRADES}
```

This is optional for compilation, but relevant to behavioral parity.

### Development guard warning

The demo page contains an existing production environment conditional with an empty body.

It does not actually block route access.

Do not treat it as route protection. Access control must be implemented separately if required.

---

# PART 6 — HOW TO TROUBLESHOOT WITHOUT CHANGING THE WRONG FILE

## 18. First Identify the Affected Surface

Before changing code, identify where the incorrect result appears.

| Symptom | First area to inspect |
|---|---|
| Trade History header count wrong | `app/trades/page.tsx` grouping and filtered groups |
| Trade History row count wrong | `TradesTable.tsx` logical row generation and pagination |
| Trade History aggregate quantity wrong | Shared summary and table display mapping |
| Trade History entry/exit price wrong | Shared summary weighted-price calculation |
| Trade History P&L wrong | Underlying FIFO allocations and summary aggregation |
| Trade History commission wrong | Underlying fee allocations and summary aggregation |
| Trade History filter returns incomplete group | Parent grouping-before-filter sequence |
| Demo page TypeScript error | `app/demo/trades/page.tsx` table props |
| Daily Review count wrong | Daily Review parent/KPI grouping path |
| Daily Review chart wrong | Relevant Daily Review analytics component |
| Multiple surfaces wrong in the same way | Investigate the shared helper or upstream data |
| Only historical records wrong | Inspect persisted `broker_order_id` availability |

Do not jump directly to the shared helper whenever a count looks wrong.

## 19. File-by-File Investigation Sequence

Use this sequence when debugging an incorrect logical trade result.

### Step 1 — `lib/parsers/ibkrParser.ts`

Check whether the IBKR parser maps both identifiers:

```ts
brokerExecutionId
brokerOrderId
```

Verify that broker `OrderID` reaches `brokerOrderId`.

Do not remove or replace `ExecID`.

### Step 2 — `types/trade.ts`

Check that the normalized execution type includes the required fields:

```ts
brokerExecutionId?: string;
brokerOrderId?: string;
```

Check that reconstructed trade records retain access to their executions.

Do not add duplicate identity fields without a specific schema reason.

### Step 3 — `lib/storage/supabaseExecutionStorage.ts`

Check persistence:

```ts
broker_order_id: execution.brokerOrderId ?? null
```

Check hydration:

```ts
brokerOrderId:
  execution.broker_order_id ?? undefined
```

Confirm that the actual stored records contain broker order identity.

If the data is missing, distinguish a historical import issue from a parser or helper issue.

### Step 4 — `lib/parsers/pairTrades.ts`

Check whether reconstructed trade records retain the original normalized executions.

Verify that `brokerOrderId` is available through the execution objects used by the shared grouping helper.

Do not modify FIFO pairing merely to fix a table display count.

### Step 5 — `lib/trades/calculateLogicalTradeCount.ts`

Only investigate or change this file if the input records and their broker order identities are correct but the logical grouping result is still demonstrably wrong.

Check:

- Account identity.
- Open/closed role.
- Relevant execution selection.
- Broker order ID.
- Fallback execution identity.
- Fallback trade identity.
- Determinism.
- Group summary calculations.
- Multi-contract and multi-leg behavior.

A change here may affect all consumers, including Daily Review.

Run or add targeted helper tests before changing it.

### Step 6 — `app/trades/page.tsx`

For production Trade History, verify:

- The complete `trades` collection is loaded.
- The shared helper receives the complete collection.
- Grouping happens before filters.
- The filters operate on whole groups.
- Header count uses `filteredLogicalTradeGroups.length`.
- The table receives the same filtered groups.
- The toolbar still receives raw trades.

Do not create a separate count formula in the header.

### Step 7 — `components/trades/TradesTable.tsx`

Verify:

- Its props match the current interface.
- It creates one row per supplied group.
- It calls `summarizeLogicalTradeGroup()`.
- Sorting uses group activity timestamps.
- Pagination uses logical row count.
- Aggregate fields use the summary.
- Representative metadata remains separate.
- Editing uses original trade records rather than the display object.

If the parent supplies correct logical groups but the visible row is wrong, investigate the table mapping rather than changing the helper.

### Step 8 — `app/demo/trades/page.tsx`

If TypeScript reports an invalid `TradesTable` prop, inspect the demo route.

The current interface does not support:

```tsx
trades={...}
tradeCount={...}
```

The correct prop is:

```tsx
logicalTradeGroups={...}
```

Group `DEMO_TRADES` before applying filters.

### Step 9 — Validate

After the smallest appropriate change:

```bash
npm run build
```

Run the relevant unit tests when grouping, summaries, parser behavior, or persistence mapping has changed.

A successful build proves compilation and TypeScript validation. It does not prove every grouping or runtime edge case.

---

# PART 7 — KNOWN RISKS AND EDGE CASES

## 20. Multi-Leg Options Orders

**Priority: High — verification required.**

The current documented grouping dimensions do not include `contractKey`.

A multi-leg options order may contain different option contracts under one broker order identity.

If multiple contracts share the current grouping dimensions, the helper could combine records that should remain separate.

This could produce:

- Incorrect representative ticker or contract.
- Incorrect CALL/PUT display.
- Aggregated prices across different contracts.
- Incorrect quantity interpretation.
- Incorrect P&L presentation.

Before modifying the helper, create a test that represents a multi-leg broker order and determine the actual identity behavior.

Do not assume that adding `contractKey` is automatically the right fix. Confirm the correct business definition first.

Any change must be checked against the existing Daily Review behavior.

## 21. Historical Executions Without Order IDs

Older persisted executions may not have `broker_order_id`.

Fallback identity can result in separate logical groups even when newer records would be grouped.

Verify the underlying Supabase records before changing the grouping code.

Do not invent broker order identity for historical records.

## 22. Multiple Partial Exit Orders

Separate exit orders can represent separate logical trade groups.

Do not group every record belonging to the same position lifecycle into one logical trade merely because they share a contract or position.

The broker order identity is important to preserving the distinction between separate trading actions.

## 23. Representative Metadata

The current table uses a representative trade for descriptive metadata and group summary values for aggregated financial fields.

This assumes the logical group is a coherent underlying contract and order action.

The multi-leg verification is important before treating this assumption as universally valid.

## 24. Group-Wide Editing

The Trade History table currently edits the representative original manual trade.

It does not perform group-wide edit or delete operations.

Any future group-level editing feature needs a separate contract describing exactly which underlying records are changed.

Never persist the aggregate `displayTrade` object.

## 25. Different Metric Definitions

A logical trade count, execution volume, and FIFO allocation count are different metrics.

Do not make them equal by forcing all of them through the grouping helper.

Examples:

- Trade count should use logical groups where the metric represents trading actions.
- Volume should continue to use its intended quantity/execution aggregation.
- P&L and fees should continue to aggregate from their underlying accounting records.

A metric must retain its actual business definition.

## 26. Date Attribution

Trade History uses closing activity for closed groups and opening activity for open groups.

Daily Review has additional date-bucket behavior.

Do not assume date-based totals across different surfaces must reconcile when their attribution rules differ.

A cross-date or multi-session group needs an explicit product decision before changing date attribution.

## 27. Win-Rate Denominator

Daily Review KPIs currently includes breakeven groups in the closed-trade denominator.

Daily Review Insights currently excludes breakeven groups from its win-rate denominator.

This is a known Daily Review consistency issue, not a Trade History table bug.

Do not change it as part of a Trade History request.

---

# PART 8 — TESTING AND IMPLEMENTATION STATUS

## 28. Previously Recorded Tests

Previously recorded validation includes:

- Logical grouping tests: 6 tests passed.
- Logical trade summary test passed.
- IBKR CSV parser tests passed.
- Earlier production builds passed after broker order identity and persistence changes.

For the December 11 Daily Review analytics work, production builds passed after:

- Insights changes.
- P&L Over Time changes.
- Secondary Metrics changes.
- Breakdown changes.

No new targeted test run for every Daily Review component was confirmed in the previous handoff.

## 29. December 12 Trade History Validation

The Trade History refactor initially compiled but encountered a TypeScript error in the demo route.

The error was caused by the demo page still passing the old props:

```tsx
trades={filteredTrades}
tradeCount={filteredTrades.length}
```

The demo page was updated to use logical groups.

The old props were removed.

The user then ran:

```bash
npm run build
```

Final output confirmed:

```text
✓ Compiled successfully
✓ TypeScript validation passed
✓ Production build passed
```

**Current confirmed build status: PASS — December 12, 2026.**

This validates compilation and TypeScript compatibility. It does not establish that every runtime edge case in the risk section has been tested.

---

# PART 9 — STRICT INSTRUCTIONS FOR ANY NEW CHAT

## 30. How to Approach Future Requests

A new chat must follow these instructions when continuing this work.

### A. Do not assume the user wants a redesign

The user expects existing functionality and UI styling to be preserved unless a specific change is requested.

Do not restructure the table, change the visual design, or rename components simply because a different approach seems cleaner.

### B. Do not revisit completed surfaces without a reason

If the user asks about Trade History, stay within:

```text
app/trades/page.tsx
components/trades/TradesTable.tsx
app/demo/trades/page.tsx
```

Only expand the investigation when evidence identifies an upstream issue.

If the user asks about Daily Review, use the Daily Review component map in this document.

If both surfaces show the same wrong result, then inspect the shared helper and upstream data.

### C. Treat the shared helper carefully

The shared grouping helper is consumed by more than one application surface.

Changing it can affect:

- Daily Review KPIs.
- Daily Review activity.
- Daily Review insights.
- Daily Review performance.
- Daily Review breakdowns.
- Daily Review table/drawer.
- Trade History table.
- Demo Trade History.

Do not modify the shared helper to solve a local rendering issue.

Before changing it:

1. Identify the exact incorrect grouping.
2. Confirm the relevant input records.
3. Confirm broker order identity.
4. Reproduce the issue with a focused test.
5. Identify the impact on all consumers.
6. Make the smallest justified change.
7. Run relevant tests and a production build.

### D. Inspect current code before giving edits

The notes describe the last confirmed implementation, not a guarantee that the repository has not changed since.

When the user supplies current source code, treat that source as authoritative.

When an exact current file is needed, request that file or the relevant section rather than assuming the old snapshot is still current.

Never invent line numbers or claim to have inspected code that has not been provided.

### E. Make incremental changes

The preferred workflow is:

1. Identify one affected file.
2. Explain the exact issue.
3. Provide the smallest necessary replacement.
4. Wait for the user to apply it or provide the updated source.
5. Review the result.
6. Move to the next file only when needed.

Avoid asking the user to replace large sections of code when a small change is sufficient.

### F. Distinguish facts from hypotheses

When debugging:

- State what is confirmed.
- State what is suspected.
- Explain which file or data would prove or disprove the suspicion.
- Do not present a possible edge case as an established bug.

### G. Preserve the accounting model

Never sacrifice accounting correctness to make the table count look correct.

If trade count is wrong but P&L, commission, and volume are correct, investigate logical grouping and display first.

Do not casually modify parser, persistence, pairing, or accounting code.

### H. Preserve existing UI

The user expects the existing Trade History design to remain intact.

Preserve:

- Existing table columns.
- Existing styling.
- Existing row spacing.
- Existing interactions.
- Existing date and holding display behavior.
- Existing pagination presentation.

Only change UI behavior or styling when explicitly requested or when a demonstrated functional defect requires it.

### I. Validate every change

For changes affecting code, run the relevant tests and:

```bash
npm run build
```

Do not claim a build passed unless the user supplies the output or the build has actually been run and verified.

---

# PART 10 — QUICK REFERENCE

## 31. File Responsibility Map

| File | Responsibility | Current status |
|---|---|---|
| `lib/parsers/ibkrParser.ts` | Maps IBKR execution and order identifiers | Existing foundation |
| `types/trade.ts` | Defines execution and trade types | Existing foundation |
| `lib/storage/supabaseExecutionStorage.ts` | Persists and loads execution identity | Existing foundation |
| `lib/parsers/pairTrades.ts` | Deterministic FIFO trade reconstruction | Existing foundation |
| `lib/trades/calculateLogicalTradeCount.ts` | Shared logical grouping and summary | Implemented |
| `components/dashboard/daily-review/DailyReviewModal.tsx` | Daily Review logical group selection and drawer integration | Implemented |
| `components/dashboard/daily-review/DailyReviewKpis.tsx` | Logical KPI calculations | Implemented |
| `components/dashboard/daily-review/DailyReviewTradeActivity.tsx` | Logical activity timeline | Implemented |
| `components/dashboard/daily-review/DailyReviewInsights.tsx` | Logical trade insights | Implemented |
| `components/dashboard/daily-review/DailyReviewPerformance.tsx` | Logical cumulative P&L curve | Implemented |
| `components/dashboard/daily-review/DailyReviewSecondaryMetrics.tsx` | Logical secondary metrics | Implemented |
| `components/dashboard/daily-review/DailyReviewBreakdown.tsx` | Logical category breakdowns | Implemented |
| Daily Review trade table/drawer | Grouped display and summary | Implemented |
| `app/trades/page.tsx` | Production Trade History loading, grouping, filtering, count | Implemented |
| `components/trades/TradesTable.tsx` | Logical row rendering, aggregation, sorting, pagination | Implemented |
| `app/demo/trades/page.tsx` | Demo Trade History grouping and table interface | Implemented |

## 32. Current Trade History Component Contract

The current table expects:

```tsx
<TradesTable
  logicalTradeGroups={filteredLogicalTradeGroups}
  allTrades={trades}
  onSelectTrade={handleSelectTrade}
  brokerConnections={brokerConnections}
/>
```

`allTrades` is optional, but the production page supplies it for lifecycle sibling checks.

The following old props must not be used:

```tsx
trades={...}
tradeCount={...}
```

## 33. Current Non-Negotiable Logical Trade Rules

1. An execution is not automatically a logical trade.
2. A FIFO allocation is not automatically a logical trade.
3. `ExecID` and `OrderID` represent different identities.
4. Account identity must be respected when grouping.
5. Open and closed roles must remain distinct.
6. Broker order identity is the main grouping identity.
7. Fallback identity must not merge unrelated records.
8. Group complete datasets before applying filters.
9. Use the shared helper instead of recreating grouping logic.
10. Use group summaries for display aggregation.
11. Preserve underlying FIFO P&L and fee values.
12. Keep logical groups out of canonical execution persistence.
13. Preserve original trade objects for existing edit and selection behavior.
14. Keep logical trade count separate from volume and execution count.
15. Verify multi-leg options behavior before changing group identity.
16. A local Trade History issue does not automatically justify changing Daily Review or the shared helper.
17. Do not change completed UI or analytics behavior without a demonstrated reason.

---

# FINAL CHECKPOINT — DECEMBER 12, 2026

**Shared grouping engine:** Implemented.

**Daily Review:** Logical grouping integrated across the reviewed analytics surfaces, table, and drawer. Separate follow-up items remain documented.

**Production Trade History:** Updated to group complete records before filtering and render one row per logical group.

**Demo Trade History:** Updated to use the new grouped component interface.

**Canonical execution ledger:** Unchanged.

**FIFO pairing and accounting:** Unchanged.

**Production build:** Passing.

**Next priority when continuing this area:** Verify the multi-leg options order edge case and perform representative runtime checks for grouped filtering, sorting, pagination, and manual trade interactions. Do not change the shared grouping contract without evidence and focused tests.

**Instruction to the next chat:** Read this handoff before proposing code changes. Identify the exact affected surface, inspect the current source, and work only on the necessary layer. Do not redo completed work or assume that an issue in Trade History requires changes to Daily Review.


---

# ADDENDUM — DECEMBER 12, 2026
## Additional Logical Trade Grouping Work

### 1. Shared Grouping Helper Enhancement

**File:** `lib/trades/calculateLogicalTradeCount.ts`

Added:

```ts
groupTradesByLogicalContract()
```

This is an additive helper that:
- First groups trades by logical order.
- Separates different contracts using normalized `contractKey`.
- Keeps records without a contract key individually identified by trade ID.
- Preserves the existing `groupTradesByLogicalOrder()` implementation.

`calculateLogicalTradeCount()` remains unchanged and continues using `groupTradesByLogicalOrder()`.

The new helper only affects components that explicitly import and use it.

### 2. Dashboard KPI Grid — Completed

**Files:**
- `lib/dashboard/dashboardMetrics.ts`
- `lib/dashboard/dashboardMetrics.test.ts`

Dashboard KPI calculations now use logical trade groups for:
- Total trade count.
- Winning and losing trades.
- Average winning and losing trade.
- Profit factor.
- Expectancy.
- Most traded symbol.
- Average trade duration.

**Accounting boundary preserved:**

Net P&L, fees, daily P&L, and other allocation-based financial calculations remain based on the underlying FIFO-derived records.

No changes were made to canonical executions, FIFO pairing, or accounting logic.

**Validation confirmed:**
- TypeScript passed.
- Focused dashboard tests: 16/16 passed.
- Full Vitest suite: 10 files, 73 tests passed.
- Production build passed.
- `git diff --check` passed after cleaning an extra trailing blank line.

### 3. Notes — Logical Trade Linking and Snapshots

**Files:**
- `components/notes/NoteTradeSelector.tsx`
- `components/notes/NoteLinkedTrades.tsx`
- `app/notes/page.tsx` — existing integration and removal handlers remain in place.

The Notes trade picker now uses `groupTradesByLogicalContract()` and `summarizeLogicalTradeGroup()`.

Completed behavior:

- Multiple FIFO allocation records belonging to the same logical order and contract appear as one picker entry.
- Picker quantity and P&L use aggregated summary values.
- Selecting a group links its representative trade ID through the existing Notes relationship.
- The linked snapshot resolves the representative ID back to the complete logical group.
- The snapshot displays aggregated quantity and P&L.
- Existing drag behavior was adapted to move associated legacy links together.

**Database architecture unchanged:**

- No migration required.
- No changes to the `note_trades` schema.
- Notes continue referencing existing trade IDs.
- Logical groups remain derived presentation data.

**Manual verification confirmed:**
- Picker displays one grouped trade.
- Example quantity displays as 2.
- Example combined P&L displays correctly as $83.30 instead of the individual allocation value of $41.30.
- `npx tsc --noEmit` passed after the Notes changes.

A fresh full Vitest run and production build remain part of final pre-push validation.

### 4. Deliberately Deferred Notes Improvements

These are not blockers for the primary grouping requirement:

- Further refinement of aggregated entry/exit price and date presentation.
- Batch removal and parent-state synchronization for legacy duplicate links.
- Memoization of logical snapshot grouping during drag operations.

Revisit these only when needed. Do not expand the current scope unnecessarily.

### 5. Current Overall Checkpoint

| Area | Status |
|---|---|
| Shared logical grouping | Implemented |
| Contract-level grouping helper | Implemented |
| Dashboard KPI metrics | Implemented and validated |
| Daily Review | Implemented in previously documented surfaces |
| Trade History | Implemented |
| Demo Trade History | Implemented |
| Notes trade picker | Implemented and manually verified |
| Notes linked snapshot quantity and P&L | Implemented and manually verified |
| Canonical execution ledger | Unchanged |
| FIFO reconstruction | Unchanged |
| Accounting calculations | Preserved |
| Notes database schema | Unchanged |

### 6. Final GitHub Push Checklist

Before considering this work complete:

```bash
npx tsc --noEmit
npx vitest run
npm run build
git diff --check
```

Then review all changes:

```bash
git status
git diff
```

Ensure all intended source files and updated documentation are included. Preserve the existing `docs/` working notes.

After validation, commit and push the completed work to GitHub.

**Final objective:** Complete logical trade grouping across the reviewed Elite X surfaces without changing canonical execution data, FIFO reconstruction, or the accounting model.