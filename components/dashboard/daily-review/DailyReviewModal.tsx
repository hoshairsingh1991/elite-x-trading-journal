"use client";

import {
  useEffect,
  useState,
} from "react";

import {
  PanelRightClose,
} from "lucide-react";

import { Trade } from "@/types/trade";

import {
  calculateLogicalTradeCount,
  groupTradesByLogicalOrder,
} from "@/lib/trades/calculateLogicalTradeCount";

import {
  getTradeReviewKey,
  loadTradeReviewKeys,
} from "@/lib/storage/supabaseTradeReviewStorage";

import {
  loadDailyReviewTradeNoteTradeIds,
} from "@/lib/storage/supabaseDailyReviewTradeNoteStorage";

import EditTradeModal
  from "@/components/trades/EditTradeModal";

import DailyReviewHeader
  from "@/components/dashboard/daily-review/DailyReviewHeader";

import DailyReviewKpis
  from "@/components/dashboard/daily-review/DailyReviewKpis";

import DailyReviewTradeTable
  from "@/components/dashboard/daily-review/DailyReviewTradeTable";

import DailyReviewTradeActivity
  from "@/components/dashboard/daily-review/DailyReviewTradeActivity";

import DailyReviewInsights
  from "@/components/dashboard/daily-review/DailyReviewInsights";

import DailyReviewSecondaryMetrics
  from "@/components/dashboard/daily-review/DailyReviewSecondaryMetrics";

import DailyReviewBreakdown
  from "@/components/dashboard/daily-review/DailyReviewBreakdown";

import DailyReviewTradeDrawer
  from "@/components/dashboard/daily-review/DailyReviewTradeDrawer";

interface DailyReviewModalProps {
  selectedDay: number;
  currentMonth: number;
  monthName: string;
  currentYear: number;

  selectedTrades: Trade[];
  allTrades: Trade[];

  reportingCurrency: string;

  onPreviousDay: () => void;

  onNextDay: () => void;

  onClose: () => void;
}

export default function DailyReviewModal({
  selectedDay,
  currentMonth,
  monthName,
  currentYear,
  selectedTrades,
  allTrades,
  reportingCurrency,
  onPreviousDay,
  onNextDay,
  onClose,
}: DailyReviewModalProps) {

const [
  editingTrade,
  setEditingTrade,
] = useState<Trade | null>(null);

const [
  selectedAccount,
  setSelectedAccount,
] = useState<string>("ALL");

const accountOptions =
  Array.from(
    new Set(
      allTrades
        .map(
          (trade) =>
            trade.account?.trim()
        )
        .filter(
          (
            account
          ): account is string =>
            Boolean(account)
        )
    )
  ).sort(
    (
      first,
      second
    ) =>
      first.localeCompare(
        second
      )
  );

const filteredSelectedTrades =
  selectedAccount === "ALL"
    ? selectedTrades
    : selectedTrades.filter(
        (trade) =>
          trade.account?.trim() ===
          selectedAccount
      );

const realizedSelectedTrades =
  filteredSelectedTrades.filter(
    (trade) =>
      !trade.isOpen &&
      trade.status !== "OPEN"
  );

  const logicalTradeGroups =
  groupTradesByLogicalOrder(
    filteredSelectedTrades
  );

const selectionContext =
  `${currentYear}-${currentMonth}-${selectedDay}:${selectedAccount}`;

const [
  tradeSelection,
  setTradeSelection,
] = useState<{
  context: string;
  mode: "auto" | "manual" | "none";
  tradeId: string | null;
}>(() => ({
  context: selectionContext,
  mode: "auto",
  tradeId: null,
}));

const selectedTrade =
  tradeSelection.context !== selectionContext ||
  tradeSelection.mode === "auto"
    ? filteredSelectedTrades[0] ?? null
    : tradeSelection.mode === "none"
      ? null
      : filteredSelectedTrades.find(
          (trade) =>
            trade.id === tradeSelection.tradeId
        ) ??
        filteredSelectedTrades[0] ??
        null;

        const selectedLogicalTradeGroup =
  selectedTrade
    ? logicalTradeGroups.find(
        (group) =>
          group.trades.some(
            (groupTrade) =>
              groupTrade.id === selectedTrade.id
          )
      ) ?? null
    : null;

const [
  tradeDrawerCollapsed,
  setTradeDrawerCollapsed,
] = useState(
  filteredSelectedTrades.length > 0
);



const [
  reviewedTradeKeys,
  setReviewedTradeKeys,
] = useState<Set<string>>(
  new Set()
);

const [tradeNoteIds, setTradeNoteIds] =
  useState<Set<string>>(new Set());

useEffect(() => {

  let cancelled = false;

  async function loadReviewedTradeKeys() {

    setReviewedTradeKeys(
      new Set()
    );

    const reviewPairs =
      (
        selectedAccount === "ALL"
          ? selectedTrades
          : selectedTrades.filter(
              (trade) =>
                trade.account?.trim() ===
                selectedAccount
            )
      )
        .filter(
          (trade) =>
            !trade.isOpen &&
            trade.status !== "OPEN" &&
            Boolean(
              trade.executions?.[0]?.id &&
              trade.executions?.[1]?.id
            )
        )
        .map(
          (trade) => ({
            entryExecutionId:
              trade.executions![0].id,

            exitExecutionId:
              trade.executions![1].id,
          })
        );

    if (
      reviewPairs.length === 0
    ) {
      return;
    }

    try {

      const keys =
        await loadTradeReviewKeys(
          reviewPairs
        );

      if (!cancelled) {

        setReviewedTradeKeys(
          keys
        );
      }

    } catch (error) {

      console.error(
        "FAILED TO LOAD DAILY REVIEW STATUS:",
        error
      );

      if (!cancelled) {

        setReviewedTradeKeys(
          new Set()
        );
      }
    }
  }

  loadReviewedTradeKeys();

  return () => {

    cancelled = true;
  };

}, [
  selectedAccount,
  selectedTrades,
]);

useEffect(() => {
  let cancelled = false;

  async function loadTradeNoteIds() {
    setTradeNoteIds(new Set());

    const tradesForNotes =
      selectedAccount === "ALL"
        ? selectedTrades
        : selectedTrades.filter(
            (trade) =>
              trade.account?.trim() === selectedAccount
          );

    const tradeIds = tradesForNotes
      .map((trade) => trade.id)
      .filter(Boolean);

    if (tradeIds.length === 0) {
      return;
    }

    try {
      const ids =
        await loadDailyReviewTradeNoteTradeIds(tradeIds);

      if (!cancelled) {
        setTradeNoteIds(ids);
      }
    } catch (error) {
      console.error(
        "FAILED TO LOAD TRADE NOTE STATUS:",
        error
      );

      if (!cancelled) {
        setTradeNoteIds(new Set());
      }
    }
  }

  void loadTradeNoteIds();

  return () => {
    cancelled = true;
  };
}, [selectedAccount, selectedTrades]);

const handleAccountChange = (
  account: string
) => {

  const nextSelectedTrades =
    account === "ALL"
      ? selectedTrades
      : selectedTrades.filter(
          (trade) =>
            trade.account?.trim() ===
            account
        );

  setSelectedAccount(
    account
  );

  setEditingTrade(
    null
  );

setTradeSelection({
  context: `${currentYear}-${currentMonth}-${selectedDay}:${account}`,
  mode: "auto",
  tradeId: null,
});

  setTradeDrawerCollapsed(
    nextSelectedTrades.length > 0
  );
};

const handleSelectTrade = (
  trade: Trade
) => {

setTradeSelection({
  context: selectionContext,
  mode: "manual",
  tradeId: trade.id,
});

  setTradeDrawerCollapsed(
    false
  );
};

const selectedTradeIndex =
  selectedTrade
    ? filteredSelectedTrades.findIndex(
        (trade) =>
          trade.id ===
          selectedTrade.id
      )
    : -1;

    const nativeSelectedTrade =
  selectedTrade
    ? allTrades.find(
        (trade) =>
          trade.id ===
          selectedTrade.id
      ) ?? selectedTrade
    : null;

const canGoPrevious =
  selectedTradeIndex > 0;

const canGoNext =
  selectedTradeIndex >= 0 &&
  selectedTradeIndex <
    filteredSelectedTrades.length - 1;

const handlePreviousTrade = () => {

  if (
    !canGoPrevious
  ) {
    return;
  }

setTradeSelection({
  context: selectionContext,
  mode: "manual",
  tradeId:
    filteredSelectedTrades[
      selectedTradeIndex - 1
    ].id,
});

  setTradeDrawerCollapsed(
    false
  );
};

const handleNextTrade = () => {

  if (
    !canGoNext
  ) {
    return;
  }

setTradeSelection({
  context: selectionContext,
  mode: "manual",
  tradeId:
    filteredSelectedTrades[
      selectedTradeIndex + 1
    ].id,
});

  setTradeDrawerCollapsed(
    false
  );
};

const handleReviewStatusChange = (
  trade: Trade,
  reviewed: boolean
) => {

  const entryExecutionId =
    trade.executions?.[0]?.id;

  const exitExecutionId =
    trade.executions?.[1]?.id;

  if (
    !entryExecutionId ||
    !exitExecutionId
  ) {
    return;
  }

  const reviewKey =
    getTradeReviewKey(
      entryExecutionId,
      exitExecutionId
    );

  setReviewedTradeKeys(
    (currentKeys) => {

      const nextKeys =
        new Set(
          currentKeys
        );

      if (reviewed) {
        nextKeys.add(
          reviewKey
        );
      } else {
        nextKeys.delete(
          reviewKey
        );
      }

      return nextKeys;
    }
  );
};

const handleEditTrade = (
  trade: Trade
) => {

  /*
   * Editing and the review drawer are mutually
   * exclusive states.
   */
  setTradeSelection({
  context: selectionContext,
  mode: "none",
  tradeId: null,
});

  setTradeDrawerCollapsed(
    false
  );

  setEditingTrade(
    trade
  );
};

  return (
    <>
      {/* ===================================================== */}
      {/* DAILY REVIEW MODAL */}
      {/* ===================================================== */}

      <div
        className="
          fixed
          inset-0
          z-[9999]
          flex
          items-center
          justify-center
          bg-black/75
          p-8
          backdrop-blur-sm
        "
      >

        {/* ================================================= */}
        {/* DAILY REVIEW SHELL */}
        {/* ================================================= */}

<div className="relative">
<div
  className={`
    relative
    flex
    gap-[8px]
    rounded-[8px]
    border
    border-white/[0.06]
    bg-[#0b1220]
    shadow-[0_0_90px_rgba(0,0,0,0.60)]
    ${
      selectedTrade && !tradeDrawerCollapsed
        ? "w-[1328px]"
        : "w-[980px]"
    }
    max-w-[calc(100vw-64px)]
  `}
>

          {/* ================================================= */}
          {/* LEFT DAILY REVIEW PANEL */}
          {/* ================================================= */}

<div
  className="
    w-[980px]
    shrink-0
  "
>
            {/* ================================================= */}
            {/* INNER MODAL SHELL */}
            {/* ================================================= */}

<div
  className={`
    min-w-0
    rounded-l-[8px]
    border
    border-white/[0.06]
    bg-[#0b0c1e]
    px-[28px]
    pt-[28px]
    pb-[28px]
${
  selectedTrade && !tradeDrawerCollapsed
    ? "rounded-r-none border-r-0"
    : "rounded-r-[8px]"
}}
              `}
            >

              {/* ================================================= */}
              {/* MAIN FLEX / SAFE ZONE */}
              {/* ================================================= */}

              <div className="flex">

                {/* LEFT SAFE ZONE */}

                <div
                  className="
                    w-[18px]
                    shrink-0
                    opacity-0
                    pointer-events-none
                    select-none
                  "
                >
                  spacer
                </div>

                {/* MAIN CONTENT */}

               <div className="flex-1">

                  {/* ================================================= */}
                  {/* HEADER */}
                  {/* ================================================= */}

<DailyReviewHeader
  selectedDay={selectedDay}
  currentMonth={currentMonth}
  monthName={monthName}
  currentYear={currentYear}
  selectedTrades={
    filteredSelectedTrades
  }
  reportingCurrency={
    reportingCurrency
  }
  accountOptions={
    accountOptions
  }
  selectedAccount={
    selectedAccount
  }
  onAccountChange={
    handleAccountChange
  }
  onPreviousDay={onPreviousDay}
  onNextDay={onNextDay}
  onClose={onClose}
/>

{/* ================================================= */}
{/* SAFE ZONE */}
{/* ================================================= */}

<div
  className="
    mt-10
    rounded-[8px]
    border
    border-white/[0.04]
    bg-[#081526]/70
    p-8
  "
>

                    <div className="h-[8px]" />

                    {/* ================================================= */}
                    {/* KPI ROW */}
                    {/* ================================================= */}

<DailyReviewKpis
  selectedTrades={
    realizedSelectedTrades
  }
  totalTradeCount={
    calculateLogicalTradeCount(
      filteredSelectedTrades
    )
  }
  reportingCurrency={
    reportingCurrency
  }
/>

                    {/* ================================================= */}
                    {/* SPACER */}
                    {/* ================================================= */}

                    <div
                      className="
                        h-[10px]
                        shrink-0
                        opacity-0
                        pointer-events-none
                        select-none
                      "
                    >
                      spacer
                    </div>

                    {/* ================================================= */}
                    {/* TRADE ACTIVITY + DAY INSIGHTS */}
                    {/* ================================================= */}

                    <div
                      className="
                        mt-3
                        w-[98%]
                        translate-x-[1%]
                        grid
                        grid-cols-1
                        gap-3
                        xl:grid-cols-[minmax(0,1.45fr)_minmax(0,0.8fr)]
                      "
                    >

<DailyReviewTradeActivity
  activityTrades={
    filteredSelectedTrades
  }
  reportingCurrency={
    reportingCurrency
  }
/>

<DailyReviewInsights
selectedTrades={
  filteredSelectedTrades
}
  reportingCurrency={
    reportingCurrency
  }
/>

                    </div>

                    {/* ================================================= */}
                    {/* SECONDARY METRICS */}
                    {/* ================================================= */}

                    <div
                      className="
                        h-[10px]
                        shrink-0
                        opacity-0
                        pointer-events-none
                        select-none
                      "
                    >
                      spacer
                    </div>

<DailyReviewSecondaryMetrics
  selectedTrades={realizedSelectedTrades}
  activityTrades={filteredSelectedTrades}
  reportingCurrency={reportingCurrency}
/>

                    {/* ================================================= */}
                    {/* SPACER */}
                    {/* ================================================= */}

                    <div
                      className="
                        h-[10px]
                        shrink-0
                        opacity-0
                        pointer-events-none
                        select-none
                      "
                    >
                      spacer
                    </div>

                    {/* ================================================= */}
                    {/* BREAKDOWN */}
                    {/* ================================================= */}

                    <div
                      className="
                        w-[98%]
                        translate-x-[1%]
                      "
                    >

<DailyReviewBreakdown
selectedTrades={
  realizedSelectedTrades
}
  reportingCurrency={
    reportingCurrency
  }
/>

                    </div>

                    {/* ================================================= */}
                    {/* SPACER */}
                    {/* ================================================= */}

                    <div
                      className="
                        h-[0px]
                        shrink-0
                        opacity-0
                        pointer-events-none
                        select-none
                      "
                    >
                      spacer
                    </div>

                    {/* ================================================= */}
                    {/* SPACER */}
                    {/* ================================================= */}

                    <div
                      className="
                        h-[10px]
                        shrink-0
                        opacity-0
                        pointer-events-none
                        select-none
                      "
                    >
                      spacer
                    </div>

                    {/* ================================================= */}
                    {/* TRADE TABLE */}
                    {/* ================================================= */}

<DailyReviewTradeTable
  selectedTrades={
    filteredSelectedTrades
  }
  allTrades={
    allTrades
  }
  reportingCurrency={
    reportingCurrency
  }
  reviewedTradeKeys={
    reviewedTradeKeys
  }
  tradeNoteIds={
    tradeNoteIds
  }
  selectedTradeId={
    selectedTrade?.id ??
    null
  }
  onSelectTrade={
    handleSelectTrade
  }
  onEditTrade={
    handleEditTrade
  }
/>

                    {/* ================================================= */}
                    {/* BOTTOM SPACER */}
                    {/* ================================================= */}

                    <div
                      className="
                        h-[10px]
                        shrink-0
                        opacity-0
                        pointer-events-none
                        select-none
                      "
                    >
                      spacer
                    </div>

                  </div>
    
                </div>

                {/* RIGHT SAFE ZONE */}

                <div
                  className="
                    w-[18px]
                    shrink-0
                    opacity-0
                    pointer-events-none
                    select-none
                  "
                >
                  spacer
                </div>

              </div>

              <p
                className="
                  invisible
                  text-[18px]
                  leading-[18px]
                "
              >
                spacing
              </p>

            </div>

          </div>

          {/* ================================================= */}
          {/* ATTACHED TRADE REVIEW PANEL */}
          {/* ================================================= */}

{selectedTrade &&
  !tradeDrawerCollapsed && (
    <div
      className="
        absolute
        top-0
bottom-[18px]
        inset-y-0
        right-0
        w-[340px]
        translate-x-[0px]
      "
    >
<DailyReviewTradeDrawer
  trade={
    nativeSelectedTrade ??
    selectedTrade
  }
    logicalTradeGroup={
    selectedLogicalTradeGroup ?? undefined
  }

  onClose={() =>
    setTradeDrawerCollapsed(
      true
    )
  }
  onReviewStatusChange={
    handleReviewStatusChange
  }
  onNotesChanged={(
    tradeId,
    hasNotes
  ) => {
    setTradeNoteIds((currentIds) => {
      const nextIds = new Set(currentIds);

      if (hasNotes) {
        nextIds.add(tradeId);
      } else {
        nextIds.delete(tradeId);
      }

      return nextIds;
    });
  }}
  onPreviousTrade={
    handlePreviousTrade
  }
  onNextTrade={
    handleNextTrade
  }
  canGoPrevious={
    canGoPrevious
  }
  canGoNext={
    canGoNext
  }
/>
    </div>
  )}

        </div>

        {/* ================================================= */}
        {/* COLLAPSED TRADE REVIEW TOGGLE */}
        {/* ================================================= */}

        {selectedTrade &&
          tradeDrawerCollapsed && (
            <button
              type="button"
              onClick={() =>
                setTradeDrawerCollapsed(
                  false
                )
              }
              aria-label="Expand trade review"
              title="Expand trade review"
              className="
                absolute
                -right-6
                top-[38px]
                z-20
                flex
                h-10
                w-6
                -translate-y-1/2
                items-center
                justify-center
                rounded-r-[8px]
                border
                border-white/[0.06]
                border-l-0
                bg-[#07111d]
                text-slate-400
                shadow-[0_0_20px_rgba(0,0,0,0.35)]
                transition
                hover:bg-[#0b1220]
                hover:text-white
              "
            >
              <PanelRightClose
                className="h-4 w-4"
              />
            </button>
          )}

      </div>

    </div>

      {/* ===================================================== */}
      {/* EDIT TRADE MODAL */}
      {/* ===================================================== */}

      <EditTradeModal
        open={
          !!editingTrade
        }
        trade={
          editingTrade
        }
        allTrades={
          allTrades
        }
        onClose={() =>
          setEditingTrade(
            null
          )
        }
      />

    </>
  );
}