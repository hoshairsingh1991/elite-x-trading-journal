"use client";

import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import { Trade } from "@/types/trade";

import { supabase }
from "@/lib/supabase";

import EditTradeModal
from "@/components/trades/EditTradeModal";

import {
  formatCurrency,
} from "@/lib/utils/formatCurrency";

import AssetIcon from "@/components/common/AssetIcon";

import type {
  LogicalTradeGroup,
  LogicalTradeSummary,
} from "@/lib/trades/calculateLogicalTradeCount";

import {
  summarizeLogicalTradeGroup,
} from "@/lib/trades/calculateLogicalTradeCount";

interface BrokerConnection {
  broker_account_id: string;
  account_alias: string;
}

interface LogicalTradeTableRow {
  group: LogicalTradeGroup;
  trade: Trade;
  summary: LogicalTradeSummary;
  activityTimestamp: number;
}

interface TradesTableProps {
  logicalTradeGroups: LogicalTradeGroup[];
  allTrades?: Trade[];
  onSelectTrade: (trade: Trade) => void;
  brokerConnections: BrokerConnection[];
}

// =====================================================
// LOCAL DATE PARSER
// FIXES UTC DATE DRIFT
// =====================================================

function parseLocalDate(
  dateString: string
) {

  const cleanDate =
    dateString.includes("T")
      ? dateString.split("T")[0]
      : dateString;

  const [
    year,
    month,
    day,
  ] = cleanDate
    .split("-")
    .map(Number);

  return new Date(
    year,
    month - 1,
    day
  );
}

export default function TradesTable({
  logicalTradeGroups,
  allTrades = [],
  onSelectTrade,
  brokerConnections,
}: TradesTableProps) {

const accountMap = new Map(
  brokerConnections.map((broker) => [
    broker.broker_account_id,
    broker.account_alias,
  ])
);

  const [
  editingTrade,
  setEditingTrade,
] = useState<Trade | null>(
  null
);

// =================================================
// PAGINATION
// =================================================

const TRADES_PER_PAGE = 50;

const [
  currentPage,
  setCurrentPage,
] = useState(1);

  // =================================================
  // SAFETY
  // =================================================

const handleDeleteTrade =
  async (
    trade: Trade
  ) => {

    if (
      !trade.contractKey
    ) {

      return;
    }

    const confirmed =
      window.confirm(
        "Delete this trade lifecycle?"
      );

    if (!confirmed) {

      return;
    }

    const {
      error,
    } = await supabase
      .from("executions")
      .delete()
      .eq(
        "contract_key",
        trade.contractKey
      );

    if (error) {

      console.error(
        "FAILED TO DELETE TRADE:",
        error
      );

      return;
    }

    window.location.reload();
  };

// =================================================
// MODAL SAFETY
// =================================================

const handleSelectTrade =
  (
    trade: Trade
  ) => {

    if (
      !trade.contractKey?.startsWith(
        "MANUAL-"
      )
    ) {

      return;
    }

    onSelectTrade(
      trade
    );
  };

// =================================================
// SORT LOGICAL TRADES
// NEWEST ACTIVITY → OLDEST
// CLOSED: GROUP CLOSE TIMESTAMP
// OPEN: GROUP OPEN TIMESTAMP
// =================================================

const sortedLogicalTradeRows = useMemo(() => {

  const rows: LogicalTradeTableRow[] =
    logicalTradeGroups.map((group) => {

      const trade = group.representativeTrade;

      const summary =
        summarizeLogicalTradeGroup(group);

      const activityDate = summary.isOpen
        ? summary.openedAt ?? trade.openedAt ?? trade.date
        : summary.closedAt ?? trade.closedAt ?? trade.date;

      let activityTimestamp = 0;

      if (activityDate) {
        activityTimestamp = activityDate.includes("T")
          ? new Date(activityDate).getTime()
          : parseLocalDate(activityDate).getTime();
      }

      if (!Number.isFinite(activityTimestamp)) {
        activityTimestamp = 0;
      }

      return {
        group,
        trade,
        summary,
        activityTimestamp,
      };
    });

  return rows.sort(
    (a, b) =>
      b.activityTimestamp - a.activityTimestamp
  );

}, [logicalTradeGroups]);

// =================================================
// PAGINATION CALCULATION
// =================================================

const totalPages = Math.max(
  1,
  Math.ceil(
    sortedLogicalTradeRows.length /
      TRADES_PER_PAGE
  )
);

const paginatedLogicalTradeRows = useMemo(() => {

  const startIndex =
    (currentPage - 1) * TRADES_PER_PAGE;

  const endIndex =
    startIndex + TRADES_PER_PAGE;

  return sortedLogicalTradeRows.slice(
    startIndex,
    endIndex
  );

}, [
  sortedLogicalTradeRows,
  currentPage,
]);

useEffect(() => {
  if (currentPage > totalPages) {
    setCurrentPage(1);
  }
}, [
  currentPage,
  totalPages,
]);

  return (

    <>
    

{/* ================================================= */}
{/* TABLE WRAPPER */}
{/* ================================================= */}

<div className="mr-10">

  <div
    className="
      overflow-hidden
      rounded-[8px]
      border
      border-white/[0.06]
      bg-[#0b1220]
    "
  >

<div className="px-4 pb-4 pt-4">

<div
  className="
    grid
    [--trade-row-height:50px]
    [--trade-content-y:0px]
    grid-cols-[0.90fr_0.82fr_0.9fr_0.65fr_1.15fr_0.8fr_0.75fr_0.8fr_0.8fr_60px_1fr_0.9fr_0.72fr_0.95fr]
  "
  style={{
    gridAutoRows:
      "var(--trade-row-height)",
  }}
>

  {[
    "Symbol",
    "Open Date",
    "Close Date",
    "Holding",
    "Account",
    "Type",
    "Side",
    "Entry",
    "Exit",
    "Qty",
    "Net P&L",
    "Commission",
     "Result",
    "Status",
  ].map((header) => (

<div
  key={header}
  className={`
    flex
    h-[36px]
    items-center
    translate-y-[5px]
    justify-center
    border-b
    border-white/[0.05]
    px-3
    text-center
    text-[12px]
    font-semibold
    uppercase
    tracking-[0.08em]
    text-slate-500

${
  header === "Symbol"
    ? "relative left-[8px]"
    : header === "Open Date"
    ? "relative left-[0px]"
    : header === "Close Date"
    ? "relative left-[10px]"
    : header === "Holding"
    ? "relative left-[16px]"
    : header === "Account"
    ? "relative left-[14px]"
    : header === "Type"
    ? "relative left-[26px]"
    : header === "Side"
    ? "relative left-[24px]"
    : header === "Entry"
    ? "relative left-[18px]"
    : header === "Exit"
    ? "relative left-[8px]"
    : header === "Qty"
    ? "relative left-[6px]"
    : header === "Net P&L"
    ? "relative left-[4px]"
    : header === "Commission"
    ? "relative left-[-2px]"
    : header === "Result"
    ? "relative left-[0px]"
    : header === "Status"
    ? "relative left-[-20px]"
    : "relative left-[0px]"
}
`}
>
  {header}
</div>

  ))}

</div>

{/* ================================================= */}
{/* SCROLLABLE TRADE BODY */}
{/* ================================================= */}

<div
  className="
    h-[calc(100vh-300px)]
    min-h-[500px]
       overflow-x-hidden
    overflow-y-auto
    scrollbar-thin
    scrollbar-track-transparent
    scrollbar-thumb-white/[0.10]
  "
>
  <div
    className="
      grid
      grid-cols-1
      [--trade-row-height:50px]
      [--trade-content-y:0px]
    "
    style={{
      gridAutoRows:
        "var(--trade-row-height)",
    }}
  >

{paginatedLogicalTradeRows.map(
  ({ group, trade, summary }) => {

    // Presentation-only aggregated values.
    // Keep the original trade for editing and selection.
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

    const isWinner =
      summary.status === "WIN";

    const isOpen =
      summary.isOpen;

// =================================================
// LIFECYCLE ACTION LOCK
// =================================================

const hasClosedSiblingInLifecycle =
  isOpen &&
  trade.contractKey?.startsWith(
    "MANUAL-"
  ) &&
  allTrades.some(
    (otherTrade) =>
      otherTrade.id !==
        trade.id &&
      otherTrade.contractKey ===
        trade.contractKey &&
      otherTrade.status !== "OPEN"
  );

const isActionLocked =
  hasClosedSiblingInLifecycle;

                  const formattedDate =
                    parseLocalDate(
                      trade.date
                    ).toLocaleDateString(
                      "en-US",
                      {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      }
                    );

                  return (

<div
  key={group.key}
  className="
    relative
    grid
    h-[var(--trade-row-height)]
    grid-cols-[0.90fr_0.82fr_0.9fr_0.65fr_1.15fr_0.8fr_0.75fr_0.8fr_0.8fr_60px_1fr_0.9fr_0.72fr_0.95fr]
    transition-all
    duration-200
    ease-[cubic-bezier(0.22,1,0.36,1)]
    hover:z-10
    hover:-translate-y-[0.5px]
    hover:scale-[1.001]
    hover:bg-white/[0.022]
    hover:shadow-[0_3px_10px_rgba(0,0,0,0.14),inset_0_1px_0_rgba(255,255,255,0.025)]
  "
>

{/* SYMBOL */}

<div
  onClick={() =>
    handleSelectTrade(
      trade
    )
  }
  className="
    flex
    h-[var(--trade-row-height)]
    cursor-pointer
    items-center
    justify-center
    border-b
    border-white/[0.04]
    px-5
  "
>
 <div className="grid w-[76px] shrink-0 grid-cols-[20px_minmax(0,1fr)] items-center gap-2">
<AssetIcon
  ticker={trade.ticker}
  assetType={trade.assetType}
  contractKey={trade.contractKey}
  exchange={
    trade.executions?.find(
      (execution) =>
        execution.exchange &&
        execution.exchange.trim() !== ""
    )?.exchange
  }
  size="sm"
/>

    <div className="flex min-w-0 flex-col items-start">
      {/* TICKER */}

      <span
        className="
          truncate
          text-[14px]
          font-bold
          tracking-wide
          text-slate-200
        "
      >
        {trade.ticker}
      </span>

      {/* EXCHANGE */}

      <span
        className="
          text-[10px]
          font-medium
          uppercase
          tracking-[0.08em]
          text-slate-500
        "
      >
        {trade.executions?.find(
          (execution) =>
            execution.exchange &&
            execution.exchange.trim() !== ""
        )?.exchange || "--"}
      </span>
    </div>
  </div>
</div>

{/* OPEN DATE */}

<div
  onClick={() =>
    handleSelectTrade(
      trade
    )
  }
  className="flex h-[var(--trade-row-height)] cursor-pointer items-center justify-center border-b border-white/[0.04] px-5 text-center text-[13px] font-medium text-slate-400"
>
{displayTrade.openedAt
  ? (() => {
      const openedDate =
        new Date(displayTrade.openedAt);

return (
  <div className="flex flex-col items-center justify-center">
   <span className="whitespace-nowrap text-[13px] font-medium text-slate-300">
      {openedDate.toLocaleDateString(
        "en-US",
        {
          month: "short",
          day: "numeric",
          year: "numeric",
        }
      )}
    </span>

<span className="mt-[4px] text-[11px] font-medium text-slate-500">
  {displayTrade.openedAt?.includes("T")
    ? openedDate.toLocaleTimeString(
        "en-US",
        {
          hour: "2-digit",
          minute: "2-digit",
        }
      )
    : "--"}
</span>
  </div>
);
      })()
    : "--"}
</div>


{/* CLOSE DATE */}

<div
  onClick={() =>
    handleSelectTrade(
      trade
    )
  }
  className="relative left-[10px] flex h-[var(--trade-row-height)] cursor-pointer items-center justify-center border-b border-white/[0.04] px-5 text-center text-[13px] font-medium text-slate-400"
>
{displayTrade.closedAt
  ? (() => {
      const closedDate =
        new Date(displayTrade.closedAt);

{/* CLOSE DATE */}

return (
  <div className="flex flex-col items-center justify-center">
    <span className="text-[13px] font-medium text-slate-300">
      {closedDate.toLocaleDateString(
        "en-US",
        {
          month: "short",
          day: "numeric",
          year: "numeric",
        }
      )}
    </span>

<span className="mt-[4px] text-[11px] font-medium text-slate-500">
  {displayTrade.closedAt?.includes("T")
    ? closedDate.toLocaleTimeString(
        "en-US",
        {
          hour: "2-digit",
          minute: "2-digit",
        }
      )
    : "--"}
</span>
  </div>
);
})()
: "--"}
</div>

{/* HOLDING */}

{displayTrade.openedAt ? (
  (() => {

    // =================================================
    // DETERMINE TIMESTAMP PRECISION
    // =================================================

    const hasExactTimestamps =
      displayTrade.openedAt.includes("T") &&
      !!displayTrade.closedAt &&
      displayTrade.closedAt.includes("T");

    let holding = "";

    // =================================================
    // NEW DATA
    // EXACT EXECUTION TIMESTAMPS AVAILABLE
    // =================================================

    if (hasExactTimestamps) {

      const openedTime =
        new Date(
          displayTrade.openedAt
        ).getTime();

      const endTime =
        displayTrade.closedAt
          ? new Date(
              displayTrade.closedAt
            ).getTime()
          : Date.now();

      const totalMinutes =
        Math.max(
          0,
          Math.floor(
            (endTime - openedTime) /
              (1000 * 60)
          )
        );

      const totalHours =
        Math.floor(
          totalMinutes / 60
        );

      const days =
        Math.floor(
          totalHours / 24
        );

      const hours =
        totalHours % 24;

      holding =
        days > 0
          ? `${days}d ${hours}h`
          : totalHours > 0
            ? `${totalHours}h`
            : `${totalMinutes}m`;

    }

    // =================================================
    // LEGACY DATA
    // DATE ONLY — NO EXECUTION TIMESTAMP
    // =================================================

    else {

      const openDate =
        displayTrade.openedAt.split("T")[0];

      const closeDate =
        displayTrade.closedAt
          ? displayTrade.closedAt.split("T")[0]
          : null;

      if (closeDate) {

        const [
          openYear,
          openMonth,
          openDay,
        ] = openDate
          .split("-")
          .map(Number);

        const [
          closeYear,
          closeMonth,
          closeDay,
        ] = closeDate
          .split("-")
          .map(Number);

        const openCalendarDate =
          new Date(
            openYear,
            openMonth - 1,
            openDay
          );

        const closeCalendarDate =
          new Date(
            closeYear,
            closeMonth - 1,
            closeDay
          );

        const calendarDays =
          Math.floor(
            (
              closeCalendarDate.getTime() -
              openCalendarDate.getTime()
            ) /
            (1000 * 60 * 60 * 24)
          );

        holding =
          calendarDays === 0
            ? "1d"
            : `${calendarDays}d`;

      } else {

        // =================================================
        // LEGACY OPEN TRADE
        // DATE ONLY — CALCULATE THROUGH TODAY
        // =================================================

        const [
          openYear,
          openMonth,
          openDay,
        ] = openDate
          .split("-")
          .map(Number);

        const openCalendarDate =
          new Date(
            openYear,
            openMonth - 1,
            openDay
          );

        const today =
          new Date();

        const todayCalendarDate =
          new Date(
            today.getFullYear(),
            today.getMonth(),
            today.getDate()
          );

        const calendarDays =
          Math.floor(
            (
              todayCalendarDate.getTime() -
              openCalendarDate.getTime()
            ) /
            (1000 * 60 * 60 * 24)
          );

        holding =
          calendarDays === 0
            ? "1d"
            : `${calendarDays}d`;

      }

    }

    return (
      <div className="relative left-[12px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-5">

        {displayTrade.status === "OPEN" ? (

          <div className="group relative flex items-center justify-center">

            {/* LIVE DOT */}

            <div className="h-[8px] w-[8px] shrink-0 rounded-full bg-emerald-400" />

            {/* EXPLICIT GAP */}

            <span className="w-[6px]" />

            {/* HOLDING */}

            <span className="text-[13px] font-medium text-cyan-400">
              {holding}
            </span>

            {/* TOOLTIP */}

            <div className="pointer-events-none absolute bottom-[135%] hidden whitespace-nowrap text-[12px] font-semibold tracking-[0.03em] text-slate-400 group-hover:block">
              Position still open for{" "}
              {holding}
            </div>

          </div>

        ) : (

          <span className="ml-[6px] text-[13px] font-medium text-cyan-400">
            {holding}
          </span>

        )}

      </div>
    );

  })()
) : (
  <div className="flex h-[40px] items-center justify-center border-b border-white/[0.04] px-5">
    <span className="text-[13px] font-medium text-slate-500">
      --
    </span>
  </div>
)}

{/* ACCOUNT */}

<div
  onClick={() =>
    handleSelectTrade(
      trade
    )
  }
className="
  relative
  left-[16px]
  flex
  h-[var(--trade-row-height)]
  cursor-pointer
  flex-col
  items-center
  justify-center
  border-b
  border-white/[0.04]
  px-5
  text-center
"
>
  <span className="text-[13px] font-medium text-slate-300">
    {accountMap.get(
      trade.account || ""
    ) || "Account"}
  </span>

  <span className="mt-[4px] text-[11px] font-medium tracking-wide text-slate-500">
    ••{trade.account?.slice(-4) || "----"}
  </span>
</div>


{/* TYPE */}

<div className="relative left-[30px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-5">
  <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-sky-400">
    {trade.assetType || "TRADE"}
  </span>
</div>

{/* SIDE */}

<div className="relative left-[30px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-5">

  <span
className={`text-[12px] font-bold uppercase tracking-[0.10em] ${
  trade.assetType === "Options"
    ? trade.contractKey?.endsWith("_C")
      ? "text-cyan-400"
      : trade.contractKey?.endsWith("_P")
      ? "text-amber-400"
      : "text-slate-400"
    : trade.side === "LONG"
    ? "text-emerald-400"
    : "text-red-400"
}`}
  >
    {trade.assetType === "Options"
      ? trade.contractKey?.endsWith("_C")
        ? "CALL"
        : trade.contractKey?.endsWith("_P")
        ? "PUT"
        : "OPTION"
      : trade.side}
  </span>

</div>

{/* ENTRY */}

<div className="relative left-[20px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-5 text-center text-[14px] font-medium text-slate-400">
  {displayTrade.entryPrice > 0
    ? formatCurrency(
        Number(displayTrade.entryPrice),
        displayTrade.currency
      )
    : "--"}
</div>

{/* EXIT */}

<div className="relative left-[14px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-5 text-center text-[14px] font-medium text-slate-400">

  {displayTrade.exitPrice != null ? (

    displayTrade.exitPrice === 0 &&
    displayTrade.status === "LOSS"

      ? (
          <span className="text-[12px] font-bold tracking-[0.02em] text-red-400">
            Expired Worthless
          </span>
        )

      : (
          formatCurrency(
            Number(displayTrade.exitPrice),
            displayTrade.currency
          )
        )

  ) : "--"}

</div>

{/* QTY */}

<div className="relative left-[10px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-1 text-center text-[14px] font-medium text-slate-400">
  {displayTrade.assetType === "Stocks"
    ? Number(displayTrade.quantity).toLocaleString("en-US", {
        maximumFractionDigits: 4,
      })
    : displayTrade.quantity}
</div>

{/* PNL */}

<div
  className={`relative left-[8px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-5 text-center text-[14px] font-semibold tracking-tight ${
    isWinner
      ? "text-emerald-300"
      : isOpen
      ? "text-slate-300"
      : "text-red-300"
  }`}
>
  {isOpen ? (
    "—"
  ) : (
    <>
      {displayTrade.pnl >= 0 ? "+" : "-"}

      {formatCurrency(
        Math.abs(Number(displayTrade.pnl)),
        displayTrade.currency
      )}
    </>
  )}
</div>

{/* COMMISSION */}

<div
  className={`relative left-[4px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-5 text-center text-[14px] font-medium ${
    Number(displayTrade.fees ?? 0) < 0
      ? "text-emerald-400"
      : "text-slate-500"
  }`}
>
  {formatCurrency(
    Number(displayTrade.fees ?? 0),
    displayTrade.feeCurrency ||
      displayTrade.currency
  )}
</div>

{/* RESULT */}

<div className="relative left-[4px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-3 text-center">
  <span
    className={`text-[12px] font-bold uppercase tracking-[0.12em] ${
      displayTrade.status === "WIN"
        ? "text-emerald-400"
        : displayTrade.status === "LOSS"
        ? "text-red-400"
        : "text-slate-500"
    }`}
  >
    {displayTrade.status === "WIN"
      ? "WIN"
      : displayTrade.status === "LOSS"
      ? "LOSS"
      : "--"}
  </span>
</div>

{/* STATUS */}

<div className="relative left-[-10px] flex h-[var(--trade-row-height)] items-center justify-center border-b border-white/[0.04] px-5">

  <span
    className={`text-[12px] font-bold uppercase tracking-[0.12em] ${
      isOpen
        ? "text-amber-400"
        : "text-slate-400"
    }`}
  >
    {isOpen
      ? "OPEN"
      : "CLOSED"}
  </span>

  {/* EDIT BUTTON */}

{trade.contractKey?.startsWith(
  "MANUAL-"
) &&
  !isActionLocked && (

  <button
    onClick={(
      event
    ) => {

      event.stopPropagation();

      setEditingTrade(
        trade
      );
    }}
   className="absolute right-[-6px] flex h-[30px] w-[30px] items-center justify-center text-[15px] text-red-400 transition-all duration-150 hover:scale-110 hover:text-red-300 hover:drop-shadow-[0_0_6px_rgba(248,113,113,0.55)]"
  >
    ✎
  </button>

)}

                      </div>

                                    </div>
              );
            }
          )}
        </div>
 </div>

        {/* ================================================= */}
        {/* PAGINATION */}
        {/* ================================================= */}

        <div className="flex h-[56px] items-center justify-between border-t border-white/[0.05] px-5">

{/* RESULT COUNT */}

<div className="translate-x-[20px] text-[12px] font-medium tracking-[0.02em] text-slate-500">
  {sortedLogicalTradeRows.length === 0 ? (
    "No trades"
  ) : (
    <>
      Showing{" "}
      <span className="text-slate-400">
        {(currentPage - 1) *
          TRADES_PER_PAGE +
          1}
      </span>
      {"–"}
      <span className="text-slate-400">
        {Math.min(
          currentPage * TRADES_PER_PAGE,
          sortedLogicalTradeRows.length
        )}
      </span>
      {" of "}
      <span className="text-slate-400">
        {sortedLogicalTradeRows.length}
      </span>
    </>
  )}
</div>

{/* PAGE CONTROLS */}

          {totalPages > 1 && (
            <div className="flex items-center gap-1">

              {/* PREVIOUS */}

              <button
                type="button"
                onClick={() =>
                  setCurrentPage((page) =>
                    Math.max(
                      1,
                      page - 1
                    )
                  )
                }
                disabled={
                  currentPage === 1
                }
                className="
                  flex
                  h-[30px]
                  w-[30px]
                  items-center
                  justify-center
                  rounded-[8px]
                  text-[14px]
                  text-slate-500
                  transition-all
                  hover:bg-white/[0.04]
                  hover:text-slate-300
                  disabled:pointer-events-none
                  disabled:opacity-30
                "
              >
                ‹
              </button>

              {/* PAGE NUMBERS */}

              {Array.from(
                {
                  length: totalPages,
                },
                (_, index) =>
                  index + 1
              ).map((page) => (
                <button
                  key={page}
                  type="button"
                  onClick={() =>
                    setCurrentPage(page)
                  }
                  className={`
                    flex
                    h-[30px]
                    min-w-[30px]
                    items-center
                    justify-center
                    rounded-[8px]
                    px-2
                    text-[12px]
                    font-semibold
                    transition-all
                    ${
                      currentPage === page
                        ? "bg-white/[0.08] text-slate-200"
                        : "text-slate-500 hover:bg-white/[0.04] hover:text-slate-300"
                    }
                  `}
                >
                  {page}
                </button>
              ))}

              {/* NEXT */}

              <button
                type="button"
                onClick={() =>
                  setCurrentPage((page) =>
                    Math.min(
                      totalPages,
                      page + 1
                    )
                  )
                }
                disabled={
                  currentPage === totalPages
                }
                className="
                  flex
                  h-[30px]
                  w-[30px]
                  items-center
                  justify-center
                  rounded-[8px]
                  text-[14px]
                  text-slate-500
                  transition-all
                  hover:bg-white/[0.04]
                  hover:text-slate-300
                  disabled:pointer-events-none
                  disabled:opacity-30
                "
              >
                ›
              </button>

            </div>
          )}

        </div>

      </div>
    </div>
        </div>

<EditTradeModal
  open={!!editingTrade}
  trade={editingTrade}
  allTrades={allTrades}
  onClose={() =>
    setEditingTrade(null)
  }
/>

    </>
  );
}