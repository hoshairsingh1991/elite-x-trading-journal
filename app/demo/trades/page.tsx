"use client";

import { useState, useMemo } from "react";
import { DEMO_TRADES } from "@/lib/demo/demoDataset";

import Sidebar from "@/components/layout/Sidebar";
import TradesToolbar from "@/components/trades/TradesToolbar";
import TradesTable from "@/components/trades/TradesTable";
import UserMenuV2 from "@/components/layout/UserMenuV2";
import TradeDetailModal from "@/components/trades/TradeDetailModal";

import {
  groupTradesByLogicalOrder,
  summarizeLogicalTradeGroup,
} from "@/lib/trades/calculateLogicalTradeCount";

import { Trade } from "@/types/trade";

export default function DemoTradesPage() {
  // Development Guard
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ENABLE_DEMO_ROUTE !== "true"
  ) {
    // Allowed for local screenshot generation.
  }

  // =================================================
  // FILTER STATE
  // =================================================

  const [searchQuery, setSearchQuery] = useState("");
  const [accountFilter, setAccountFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sideFilter, setSideFilter] = useState("ALL");
  const [assetFilter, setAssetFilter] = useState("ALL");

  const [selectedDatePreset, setSelectedDatePreset] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // =================================================
  // MODAL STATE
  // =================================================

  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // =================================================
  // FILTERED LOGICAL TRADE GROUPS
  // =================================================

  const filteredLogicalTradeGroups = useMemo(() => {
    // Group the complete dataset before applying filters.
    // Never filter individual allocations before grouping.
    const logicalGroups = groupTradesByLogicalOrder(DEMO_TRADES);

    const search = searchQuery.toLowerCase().trim();

    return logicalGroups.filter((group) => {
      const trade = group.representativeTrade;
      const summary = summarizeLogicalTradeGroup(group);

      // =============================================
      // SEARCH
      // =============================================

      const matchesSearch =
        !search ||
        group.trades.some((groupTrade) =>
          [
            groupTrade.ticker,
            groupTrade.contract,
          ].some((value) =>
            value?.toLowerCase().includes(search)
          )
        );

      // =============================================
      // ACCOUNT
      // =============================================

      const matchesAccount =
        accountFilter === "ALL" ||
        group.trades.some(
          (groupTrade) => groupTrade.account === accountFilter
        );

      // =============================================
      // STATUS
      // =============================================

      const matchesStatus =
        statusFilter === "ALL" ||
        summary.status === statusFilter;

      // =============================================
      // SIDE
      // =============================================

      const matchesSide =
        sideFilter === "ALL" ||
        trade.side === sideFilter;

      // =============================================
      // ASSET TYPE
      // =============================================

      const matchesAsset =
        assetFilter === "ALL" ||
        trade.assetType === assetFilter;

      // =============================================
      // DATE RANGE
      // CLOSED GROUPS: LATEST CLOSE DATE
      // OPEN GROUPS: OPEN DATE
      // =============================================

      const activityDate = summary.isOpen
        ? summary.openedAt ?? trade.date
        : summary.closedAt ?? trade.date;

      const activityDateKey =
        activityDate?.split("T")[0] ?? "";

      const matchesFromDate =
        !fromDate ||
        (!!activityDateKey && activityDateKey >= fromDate);

      const matchesToDate =
        !toDate ||
        (!!activityDateKey && activityDateKey <= toDate);

      return (
        matchesSearch &&
        matchesAccount &&
        matchesStatus &&
        matchesSide &&
        matchesAsset &&
        matchesFromDate &&
        matchesToDate
      );
    });
  }, [
    searchQuery,
    accountFilter,
    statusFilter,
    sideFilter,
    assetFilter,
    fromDate,
    toDate,
  ]);

  // =================================================
  // UNIQUE ACCOUNT COUNT
  // =================================================

  const uniqueAccountCount = useMemo(() => {
    return new Set(
      DEMO_TRADES
        .map((trade) => trade.account)
        .filter(Boolean)
    ).size;
  }, []);

  // =================================================
  // RENDER
  // =================================================

  return (
    <main className="flex h-screen overflow-hidden bg-[#020617] text-slate-400">
      {/* ================================================= */}
      {/* SIDEBAR */}
      {/* ================================================= */}

      <div className="p-4">
        <Sidebar />
      </div>

      <div className="w-8 shrink-0" />

      {/* ================================================= */}
      {/* PAGE CONTENT */}
      {/* ================================================= */}

      <section className="flex min-w-0 flex-1 flex-col overflow-hidden pr-10 pt-4">
        {/* ================================================= */}
        {/* HEADER */}
        {/* ================================================= */}

        <div className="relative z-[1000] flex h-[72px] items-center justify-between border-b border-white/[0.05] px-8">
          <div className="flex items-center">
            {/* TITLE */}

            <div className="relative">
              <h1 className="text-[24px] font-black tracking-tight text-slate-400">
                Trade History
              </h1>
            </div>

            {/* TOTAL LOGICAL TRADES */}

            <div className="relative ml-6">
              <p className="mt-1 text-[18px] font-bold text-slate-200">
                {filteredLogicalTradeGroups.length}
              </p>

              <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">
                Total Trades
              </div>
            </div>

            {/* DIVIDER */}

            <div className="relative mx-8 h-[32px] w-px bg-white/[0.08]" />

            {/* ACCOUNT COUNT */}

            <div className="relative ml-4">
              <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">
                Across
              </div>

              <div className="text-[18px] font-bold leading-none text-slate-200">
                {uniqueAccountCount}{" "}
                <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">
                  Accounts
                </span>
              </div>
            </div>

            {/* DIVIDER */}

            <div className="relative mx-8 h-[32px] w-px bg-white/[0.08]" />

            {/* LAST IMPORT */}

            <div className="relative">
              <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">
                Last Import
              </div>

              <span className="mt-1 text-[13px] font-semibold text-slate-300">
                May 31, 2026
              </span>
            </div>
          </div>

          {/* USER MENU */}

          <div className="relative flex items-center gap-4">
            <UserMenuV2 />
          </div>
        </div>

        {/* HEADER SPACER */}

        <div className="h-[16px]" />

        {/* ================================================= */}
        {/* TABLE CONTENT */}
        {/* ================================================= */}

        <div className="flex-1 overflow-y-auto pl-8 pr-10 pt-8 pb-8">
          <div className="max-w-[98.5%]">
            {/* TOOLBAR */}

            <TradesToolbar
              trades={DEMO_TRADES}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              accountFilter={accountFilter}
              setAccountFilter={setAccountFilter}
              selectedDatePreset={selectedDatePreset}
              setSelectedDatePreset={setSelectedDatePreset}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              sideFilter={sideFilter}
              setSideFilter={setSideFilter}
              assetFilter={assetFilter}
              setAssetFilter={setAssetFilter}
              fromDate={fromDate}
              setFromDate={setFromDate}
              toDate={toDate}
              setToDate={setToDate}
            />

            {/* LOGICAL TRADE HISTORY TABLE */}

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
          </div>
        </div>

        {/* ================================================= */}
        {/* TRADE DETAIL MODAL */}
        {/* ================================================= */}

        {isModalOpen && selectedTrade && (
          <TradeDetailModal
            selectedDate={selectedTrade.date}
            trades={[selectedTrade]}
            onClose={() => {
              setSelectedTrade(null);
              setIsModalOpen(false);
            }}
          />
        )}
      </section>
    </main>
  );
}