"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useRouter }
from "next/navigation";

import {
  getFxRates,
  FxRates,
  FALLBACK_RATES,
} from "@/lib/fx/fxRateProvider";

import {
  convertTradesToReportingCurrency,
} from "@/lib/fx/convertTradesToReportingCurrency";


import Sidebar from "@/components/layout/Sidebar";
import UserMenuV2 from "@/components/layout/UserMenuV2";

import DashboardHeader
from "@/components/dashboard-v2/DashboardHeader";

import KPIGrid
from "@/components/dashboard-v2/KPIGrid";

import {
  getDashboardMetrics,
  isClosedTrade,
} from "@/lib/dashboard/dashboardMetrics";

import {
  generateEquityAnalytics,
} from "@/lib/analytics/equityAnalytics";

import {
  generateRiskAnalytics,
} from "@/lib/analytics/riskAnalytics";

import {
  groupDailyPnL,
  generatePnLAnalytics,
} from "@/lib/analytics/pnlAnalytics";

import {
  generateConsistencyAnalytics,
} from "@/lib/analytics/consistencyAnalytics";

import {
  generateTradingScoreAnalytics,
} from "@/lib/analytics/tradingScoreAnalytics";

import {
  generatePerformanceBreakdownAnalytics,
} from "@/lib/analytics/performanceBreakdownAnalytics";

import {
  generateWinRateTrend,
} from "@/lib/analytics/kpiTrendAnalytics";

import TradingCalendar from "@/components/dashboard/TradingCalendar";

import TradeDetailModal from "@/components/trades/TradeDetailModal";
import AddTradeModal from "@/components/trades/AddTradeModal";

import EquityCurveCard
from "@/components/dashboard-v2/EquityCurveCard";

import EquitySection
from "@/components/dashboard-v2/EquitySection";


import ProtectedRoute from "@/components/auth/ProtectedRoute";

import SecondaryMetricsRow from "@/components/dashboard-v2/SecondaryMetricsRow";

import {
  generateSecondaryMetricsAnalytics,
} from "@/lib/analytics/secondaryMetricsAnalytics";

import {
  calculateAverageWin,
  calculateTotalFees,
  calculateTotalPnL,
  calculateTotalTrades,
  calculateWinRate,
} from "@/lib/analytics";

import {
  calculatePnLByCurrency,
  calculateFeesByCurrency,
} from "@/lib/analytics/currencyAnalytics";

import { parseIBKRCsv } from "@/lib/parsers/ibkrParser";

import { pairTrades }
from "@/lib/parsers/pairTrades";

import {
  loadExecutionsFromSupabase,
  saveExecutionsToSupabase,
} from "@/lib/storage/supabaseExecutionStorage";

import {
  loadTrades,
} from "@/lib/storage/tradeStorage";

import { supabase }
from "@/lib/supabase";

import { Trade } from "@/types/trade";

import {
  groupTradesByLogicalContract,
} from "@/lib/trades/calculateLogicalTradeCount";

export default function HomePage() {

  const router =
  useRouter();

const [selectedPreset, setSelectedPreset] =
  useState("YTD");

const [startDate, setStartDate] =
  useState<Date | null>(
    new Date(
      new Date().getFullYear(),
      0,
      1
    )
  );

const [endDate, setEndDate] =
  useState<Date | null>(
    new Date()
  );

  const [
  selectedAccount,
  setSelectedAccount,
] = useState("ALL");

const [
  manualAccountOptions,
  setManualAccountOptions,
] = useState<
  {
    value: string;
    label: string;
    source: "broker" | "manual";
  }[]
>([]);

const [
  brokerConnections,
  setBrokerConnections,
] = useState<
  {
    broker_account_id: string;
    account_alias: string;
  }[]
>([]);

useEffect(() => {
  let isMounted = true;

  const loadBrokerAccounts = async () => {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      if (isMounted) {
        setBrokerConnections([]);
      }
      return;
    }

    const {
      data,
      error,
    } = await supabase
      .from("broker_connections")
      .select("broker_account_id, account_alias")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .not("broker_account_id", "is", null);

    if (error) {
      console.error(
        "Failed to load broker account options:",
        error.code
      );
      return;
    }

    if (!isMounted) return;

    const connections = (data ?? []).flatMap(
      (connection) => {
        const accountId = connection.broker_account_id;

        if (
          typeof accountId !== "string" ||
          !accountId.trim()
        ) {
          return [];
        }

        return [{
          broker_account_id: accountId.trim(),
          account_alias:
            typeof connection.account_alias === "string"
              ? connection.account_alias.trim()
              : "",
        }];
      }
    );

    setBrokerConnections(connections);
  };

  void loadBrokerAccounts();

  return () => {
    isMounted = false;
  };
}, []);

const accountOptions = useMemo(() => {
  const brokerOptions = brokerConnections.map(
    (connection) => ({
      value: connection.broker_account_id,
      label:
        connection.account_alias ||
        connection.broker_account_id,
      source: "broker" as const,
      accountId:
        connection.broker_account_id,
    })
  );

  const manualOptions =
    manualAccountOptions.map(
      (account) => ({
        value: account.value,
        label: account.label,
        source: "manual" as const,
        accountId: null,
      })
    );

  const combined = [
    ...brokerOptions,
    ...manualOptions,
  ];

  const unique =
    new Map<
      string,
      (typeof combined)[number]
    >();

  for (const option of combined) {
    const key =
      option.value.trim().toLowerCase();

    if (!unique.has(key)) {
      unique.set(key, option);
    }
  }

  return Array.from(unique.values());
}, [
  brokerConnections,
  manualAccountOptions,
]);

const [
  reportingCurrency,
  setReportingCurrency,
] = useState("USD");

const [
  fxRates,
  setFxRates,
] = useState<FxRates>(
  FALLBACK_RATES
);

// =================================================
// REPORTING CURRENCY PERSISTENCE
// =================================================

useEffect(() => {

  const savedCurrency =
    localStorage.getItem(
      "reportingCurrency"
    );

  if (savedCurrency) {
    setReportingCurrency(
      savedCurrency
    );
  }

}, []);

useEffect(() => {

  localStorage.setItem(
    "reportingCurrency",
    reportingCurrency
  );

}, [reportingCurrency]);

const [isSyncing, setIsSyncing] =
  useState(false);

// =================================================
// FX RATES
// =================================================

useEffect(() => {

  async function loadFxRates() {

    const rates =
      await getFxRates();

    setFxRates(
      rates
    );
  }

  loadFxRates();

}, []);

// =================================================
// DASHBOARD DATE RANGE PERSISTENCE
// =================================================

const getFreshDashboardDateRange = (
  preset: string
): {
  startDate: Date | null;
  endDate: Date | null;
} => {

  const now = new Date();

  const startOfDay =
    new Date(now);

  startOfDay.setHours(
    0,
    0,
    0,
    0
  );

  const endOfDay =
    new Date(now);

  endOfDay.setHours(
    23,
    59,
    59,
    999
  );

  switch (preset) {

    case "Today":

      return {
        startDate:
          startOfDay,

        endDate:
          endOfDay,
      };


    case "This Week": {

      const start =
        new Date(
          startOfDay
        );

      const day =
        start.getDay();

      const diff =
        day === 0
          ? -6
          : 1 - day;

      start.setDate(
        start.getDate() +
        diff
      );

      return {
        startDate:
          start,

        endDate:
          endOfDay,
      };
    }


    case "This Month":

      return {
        startDate:
          new Date(
            now.getFullYear(),
            now.getMonth(),
            1,
            0,
            0,
            0,
            0
          ),

        endDate:
          endOfDay,
      };


    case "Last 30 Days": {

      const start =
        new Date(
          startOfDay
        );

      start.setDate(
        start.getDate() - 29
      );

      return {
        startDate:
          start,

        endDate:
          endOfDay,
      };
    }


    case "This Quarter": {

      const quarterStartMonth =
        Math.floor(
          now.getMonth() / 3
        ) * 3;

      return {
        startDate:
          new Date(
            now.getFullYear(),
            quarterStartMonth,
            1,
            0,
            0,
            0,
            0
          ),

        endDate:
          endOfDay,
      };
    }


    case "YTD":

      return {
        startDate:
          new Date(
            now.getFullYear(),
            0,
            1,
            0,
            0,
            0,
            0
          ),

        endDate:
          endOfDay,
      };


    default:

      return {
        startDate:
          null,

        endDate:
          null,
      };
  }
};


useEffect(() => {

  const saved =
    localStorage.getItem(
      "dashboardDateFilter"
    );

  if (!saved) {
    return;
  }

  const parsed =
    JSON.parse(saved);

  const preset =
    parsed.selectedPreset ??
    "YTD";

  setSelectedPreset(
    preset
  );

  const dynamicPresets =
    new Set([
      "Today",
      "This Week",
      "This Month",
      "Last 30 Days",
      "This Quarter",
      "YTD",
    ]);

  if (
    dynamicPresets.has(
      preset
    )
  ) {

    const freshRange =
      getFreshDashboardDateRange(
        preset
      );

    setStartDate(
      freshRange.startDate
    );

    setEndDate(
      freshRange.endDate
    );

    return;
  }

  setStartDate(
    parsed.startDate
      ? new Date(
          parsed.startDate
        )
      : null
  );

  setEndDate(
    parsed.endDate
      ? new Date(
          parsed.endDate
        )
      : null
  );

}, []);
const [selectedTrade, setSelectedTrade] =
  useState<Trade | null>(null);

const [isModalOpen, setIsModalOpen] =
  useState(false);

// =================================================
// ADD TRADE MODAL
// =================================================

  const [
    isAddTradeOpen,
    setIsAddTradeOpen,
  ] = useState(false);

  const [
  manualOpenPositions,
  setManualOpenPositions,
] = useState<Trade[]>([]);



  // =================================================
  // IMPORTED TRADES
  // =================================================

  const [
    importedTrades,
    setImportedTrades,
  ] = useState<Trade[]>([]);

// =================================================
// CANONICAL TRADE DATA REFRESH
// =================================================

const refreshTradeData =
  useCallback(
    async () => {

      // =========================================
      // LOAD CANONICAL EXECUTIONS
      // =========================================

      const storedExecutions =
        await loadExecutionsFromSupabase();

      // =========================================
      // REBUILD TRADES FROM EXECUTIONS
      // =========================================

      const rebuiltTrades =
        pairTrades(
          storedExecutions
        );

      // =========================================
      // UPDATE MANUAL OPEN POSITIONS
      // =========================================

      const openManualPositions =
        rebuiltTrades.filter(
          (trade) =>
            trade.isOpen &&
            typeof trade.contractKey === "string" &&
            trade.contractKey.startsWith(
              "MANUAL-"
            )
        );

      setManualOpenPositions(
        openManualPositions
      );

      // =========================================
      // LOAD LEGACY / LOCAL MANUAL TRADES
      // =========================================

      const manualTrades =
        loadTrades().filter(
          (trade) =>
            !trade.contractKey
        );

      // =========================================
      // UPDATE RENDER LAYER
      // =========================================

      setImportedTrades([
        ...rebuiltTrades,
        ...manualTrades,
      ]);
    },
    []
  );

// =================================================
// INITIAL TRADE DATA LOAD
// =================================================

useEffect(() => {

  refreshTradeData();

}, [
  refreshTradeData,
]);

  // =================================================
// AVAILABLE ACCOUNTS
// =================================================

const availableAccounts: string[] = [

  "ALL",

  ...Array.from(

    new Set(

      importedTrades
        .map(
          (trade) =>
            trade.account
        )
        .filter(
          (
            account
          ): account is string =>
            Boolean(account)
        )

    )

  ),

];

    // =================================================
  // ACCOUNT FILTERED TRADES
  // =================================================

  const accountFilteredTrades =

    selectedAccount === "ALL"

      ? importedTrades

      : importedTrades.filter(
          (trade) =>
            trade.account ===
            selectedAccount
        );

// =================================================
// FILTERED TRADES
// =================================================

const filteredTrades =
  accountFilteredTrades.filter(
    (trade) => {

      if (!startDate || !endDate) {
        return true;
      }

      const tradeDate =
        new Date(
          `${trade.date}T00:00:00`
        );

      const rangeStart =
        new Date(startDate);

      rangeStart.setHours(
        0,
        0,
        0,
        0
      );

      const rangeEnd =
        new Date(endDate);

      rangeEnd.setHours(
        23,
        59,
        59,
        999
      );

      return (
        tradeDate >= rangeStart &&
        tradeDate <= rangeEnd
      );

    }
  );

// =================================================
// REPORTING CURRENCY
// =================================================


const reportingTrades =
  convertTradesToReportingCurrency(
    filteredTrades,
    reportingCurrency,
    fxRates
  );

// =================================================
// ANALYTICS
// =================================================

// Activity dataset:
// Includes open and closed trades.

const activityTrades =
  reportingTrades;

// Realized dataset:
// Includes only valid, completed trades.

const realizedTrades =
  activityTrades.filter(
    isClosedTrade
  );

// =================================================
// HEADER METRICS
// =================================================

const totalPnL =
  calculateTotalPnL(
    realizedTrades
  );

// Preserve all-trade activity count.

const totalTrades =
  calculateTotalTrades(
    filteredTrades
  );

// Existing calculations retained for now.

const winRate =
  calculateWinRate(
    filteredTrades
  );

const averageWin =
  calculateAverageWin(
    filteredTrades
  );

const totalFees =
  calculateTotalFees(
    filteredTrades
  );

const pnlByCurrency =
  calculatePnLByCurrency(
    filteredTrades
  );

const feesByCurrency =
  calculateFeesByCurrency(
    filteredTrades
  );

// =================================================
// DASHBOARD METRICS
// =================================================

const dashboardMetrics =
  getDashboardMetrics({
    activityTrades,
    realizedTrades,
  });

// =================================================
// REALIZED DAILY P&L
// =================================================

const dailyPnL =
  groupDailyPnL(
    realizedTrades
  );

const pnlAggregationRange:
  | "1D"
  | "7D"
  | "30D"
  | "MTD"
  | "3M"
  | "6M"
  | "YTD"
  | "1Y"
  | "ALL" =
  !startDate || !endDate
    ? "ALL"
    : (() => {

        const start =
          new Date(startDate);

        const end =
          new Date(endDate);

        start.setHours(
          0,
          0,
          0,
          0
        );

        end.setHours(
          23,
          59,
          59,
          999
        );

        const days =
          Math.ceil(
            (
              end.getTime() -
              start.getTime()
            ) /
            (1000 * 60 * 60 * 24)
          ) + 1;

        if (days <= 14) {
          return "7D";
        }

        if (days <= 90) {
          return "30D";
        }

        return "YTD";

      })();

const pnlAnalytics =
  generatePnLAnalytics(
    realizedTrades,
    pnlAggregationRange
  );

const winRateTrend =
  generateWinRateTrend(
    realizedTrades
  );
  

const equityAnalytics =
  generateEquityAnalytics(
    dailyPnL,
    totalPnL
  );

const profitFactorTrend =
  dailyPnL.reduce<number[]>(
    (acc, day) => {

      const previous =
        acc.length > 0
          ? acc[acc.length - 1]
          : 1;

      const next =
        previous +
        day.pnl / 1000;

      acc.push(
        Math.max(
          0.5,
          next
        )
      );

      return acc;
    },
    []
  );

  const expectancyTrend =
  dailyPnL.reduce<number[]>(
    (acc, day) => {

      const previous =
        acc.length > 0
          ? acc[acc.length - 1]
          : 0;

      const next =
        previous +
        day.pnl / 500;

      acc.push(next);

      return acc;
    },
    []
  );

const drawdownTrend =
  equityAnalytics.equityCurve.map(
    (_, index) => {

      const progress =
        index /
        Math.max(
          equityAnalytics.equityCurve.length - 1,
          1
        );

      return (
        equityAnalytics.maxDrawdown *
        progress
      );
    }
  );


const avgWinLossHistogram =
  realizedTrades
    .slice(-20)
    .map(
      trade =>
        Math.abs(
          trade.pnl
        )
    );

  const bestDayTrend =
  dailyPnL.reduce<number[]>(
    (acc, day) => {

      const previous =
        acc.length > 0
          ? acc[acc.length - 1]
          : 0;

      const next =
        previous +
        Math.max(
          day.pnl,
          0
        ) / 500;

      acc.push(next);

      return acc;
    },
    []
  );

const worstDayTrend = [
  0,
  0,
  0,
  ...dailyPnL.reduce<number[]>(
    (acc, day) => {

      const previous =
        acc.length > 0
          ? acc[acc.length - 1]
          : 0;

      const next =
        previous +
        Math.min(
          day.pnl,
          0
        ) / 500;

      acc.push(next);

      return acc;
    },
    []
  ),
];

  const riskAnalytics =
  generateRiskAnalytics(
    equityAnalytics.currentDrawdown,
    dashboardMetrics.profitFactor
  );

  const winningDays =
  dailyPnL.filter(
    day => day.pnl > 0
  ).length;

const totalDays =
  dailyPnL.length;

const consistencyAnalytics =
  generateConsistencyAnalytics(
    winningDays,
    totalDays,
    equityAnalytics.equityCurve
  );

  const tradingScoreAnalytics =
  generateTradingScoreAnalytics(
    dashboardMetrics.profitFactor,
    equityAnalytics.calmarRatio,
    dashboardMetrics.totalTrades,
    consistencyAnalytics.consistencyScore
  );

  const secondaryMetricsAnalytics =
  generateSecondaryMetricsAnalytics(
    reportingTrades
  );


const performanceBreakdownAnalytics =
  generatePerformanceBreakdownAnalytics(
    reportingTrades
  );



const menuLogicalTradeCount =
  groupTradesByLogicalContract(filteredTrades).length;

const tradingDays =
  new Set(
    filteredTrades.map(
      trade => trade.date
    )
  ).size;

useEffect(() => {
  localStorage.setItem(
    "elite-x-menu-stats",
    JSON.stringify({
      totalTrades: menuLogicalTradeCount,
      totalPnL,
      tradingDays,
    })
  );
}, [
  menuLogicalTradeCount,
  totalPnL,
  tradingDays,
]);

  // =================================================
  // MODAL HANDLERS
  // =================================================

  const handleSelectTrade = (
    trade: Trade
  ) => {

    setSelectedTrade(
      trade
    );

    setIsModalOpen(true);
  };

  const handleCloseModal = () => {

    setIsModalOpen(false);

    setSelectedTrade(null);
  };



// =================================================
// MANUAL MULTI-BROKER SYNC
// =================================================

const handleTestIBKRSync =
  async () => {

    if (isSyncing) {
      return;
    }

    try {

      setIsSyncing(true);

      console.log(
        "STARTING MULTI-BROKER SYNC..."
      );

const {
  data: {
    session,
  },
} = await supabase.auth.getSession();

if (!session?.access_token) {
  console.error(
    "NO AUTHENTICATED SESSION"
  );
  return;
}

const response =
  await fetch(
    "/api/sync-all-brokers",
    {
      method: "POST",
      headers: {
        Authorization:
          `Bearer ${session.access_token}`,
      },
    }
  );

      const data =
        await response.json();

      if (!data.success) {

        console.error(
          "SYNC FAILED:",
          data
        );

        return;
      }

      // =====================================
      // RELOAD CANONICAL EXECUTIONS
      // =====================================

      const refreshedExecutions =
        await loadExecutionsFromSupabase();

      const rebuiltTrades =
        pairTrades(
          refreshedExecutions
        );

      // =====================================
      // RELOAD MANUAL TRADES
      // =====================================

      const manualTrades =
        loadTrades().filter(
          (trade) =>
            !trade.contractKey
        );

      // =====================================
      // REFRESH DASHBOARD
      // =====================================

      setImportedTrades([
        ...rebuiltTrades,
        ...manualTrades,
      ]);

      console.log(
        "MULTI-BROKER SYNC COMPLETE"
      );

    } catch (error) {

      console.error(
        "MULTI-BROKER SYNC FAILED:",
        error
      );

    } finally {

      setIsSyncing(false);

    }

  };

  // =================================================
  // CSV IMPORT
  // =================================================

  const handleCSVUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {

    const file =
      event.target.files?.[0];

    if (!file) return;

    try {

      const parsedTrades =
        await parseIBKRCsv(file);


await saveExecutionsToSupabase(
  parsedTrades
);

// =========================================
// LOAD EXECUTIONS
// =========================================

const storedExecutions =
  await loadExecutionsFromSupabase();

// =========================================
// REBUILD TRADES
// =========================================

const rebuiltTrades =
  pairTrades(
    storedExecutions
  );

// =========================================
// VERIFY EXECUTIONS DID NOT CHANGE
// =========================================

const july1After =
  storedExecutions.filter(
    execution =>
      execution.date === "2026-07-01"
  );

console.log(
  "JULY 1 AFTER PAIRTRADES:",
  july1After.length
);

console.table(july1After);

console.log(
  "========================================");

// =========================================
// MANUAL TRADES
// =========================================



const manualTrades =
  loadTrades().filter(
    (trade) =>
      !trade.contractKey
  );

setImportedTrades([
  ...rebuiltTrades,
  ...manualTrades,
]);

    } catch (error) {

      console.error(
        "CSV PARSE ERROR:",
        error
      );
    }
  };

  return (

<ProtectedRoute>

  <main className="flex h-screen overflow-hidden bg-[#020617] text-slate-300">

    {/* ================================================= */}
    {/* SIDEBAR */}
    {/* ================================================= */}

    <div className="p-[10px]">
  <Sidebar />
</div>

    {/* ================================================= */}
    {/* SIDEBAR SPACER */}
    {/* ================================================= */}

    <div className="w-0 shrink-0" />

    {/* ================================================= */}
    {/* MAIN CONTENT */}
    {/* ================================================= */}

    <section className="flex min-w-0 flex-1 flex-col overflow-hidden px-6 pt-[10px]">




        {/* ================================================= */}
        {/* SCROLL AREA */}
        {/* ================================================= */}

      <div className="flex-1 overflow-y-auto">

  <DashboardHeader
  selectedAccount={selectedAccount}
  setSelectedAccount={setSelectedAccount}
  availableAccounts={availableAccounts}
selectedPreset={selectedPreset}
startDate={startDate}
endDate={endDate}
onDateRangeChange={(
  preset,
  start,
  end
) => {

  setSelectedPreset(preset);

  setStartDate(start);

  setEndDate(end);

  localStorage.setItem(
    "dashboardDateFilter",
    JSON.stringify({
      selectedPreset: preset,
      startDate: start,
      endDate: end,
    })
  );

}}
  totalTrades={totalTrades}
  totalPnL={totalPnL}
  tradingDays={
    new Set(
      filteredTrades.map(
        trade => trade.date
      )
    ).size
  }
  isSyncing={isSyncing}
  onSync={handleTestIBKRSync}
  onUpload={handleCSVUpload}
/>

  <div className="h-4 shrink-0" />

{/* ================================================= */}
{/* TOP SECTION */}
{/* ================================================= */}

<div>

  {/* ================================================= */}
  {/* MAIN DASHBOARD CONTENT */}
  {/* ================================================= */}

  <div className="flex w-full flex-col gap-4">

  {/* ================================================= */}
  {/* KPI GRID */}
  {/* ================================================= */}

<KPIGrid
  reportingCurrency={reportingCurrency}

  dashboardMetrics={dashboardMetrics}
  equityAnalytics={equityAnalytics}
  tradingScoreAnalytics={tradingScoreAnalytics}
  consistencyScore={
    consistencyAnalytics.consistencyScore
  }

  netPnLSparklineData={dailyPnL}

  sparklineData={
    dailyPnL.map(
      day => day.pnl
    )
  }
  winRateTrend={winRateTrend}
  profitFactorTrend={profitFactorTrend}
  expectancyTrend={expectancyTrend}
  bestDayTrend={bestDayTrend}
  worstDayTrend={worstDayTrend}
  avgWinLossTrend={avgWinLossHistogram}
  drawdownTrend={drawdownTrend}
/>

{/* ================================================= */}
{/* PNL ANALYTICS */}
{/* ================================================= */}

<div className="px-4 min-[1600px]:px-8">
<EquitySection
  equityAnalytics={equityAnalytics}
  dailyPnL={dailyPnL}
  performanceBreakdownAnalytics={
    performanceBreakdownAnalytics
  }
  trades={filteredTrades}
  reportingCurrency={reportingCurrency}
  setReportingCurrency={
    setReportingCurrency
  }
  secondaryMetrics={
    <SecondaryMetricsRow
      pnlAnalytics={pnlAnalytics}
      consistencyAnalytics={
        consistencyAnalytics
      }
      equityAnalytics={
        equityAnalytics
      }
      secondaryMetricsAnalytics={
        secondaryMetricsAnalytics
      }
    />
  }
tradingCalendar={
<TradingCalendar
  trades={reportingTrades}
  allTrades={filteredTrades}
  startDate={startDate}
  endDate={endDate}
  reportingCurrency={reportingCurrency}
  onTradesChanged={refreshTradeData}
/>
}
/>
</div>


{/* ================================================= */}
{/* POSITIONS & TRADES */}
{/* ================================================= */}

{/*
<div className="pr-8">
  <PositionsTradesPanel
    trades={filteredTrades}
  />
</div>
*/}

</div> {/* closes flex w-full flex-col gap-6 */}
</div> {/* closes TOP SECTION wrapper */}

<div className="h-6 shrink-0" />
</div> {/* closes scroll area */}

{/* ================================================= */}
{/* TRADE DETAIL MODAL */}
{/* ================================================= */}

        {isModalOpen &&
          selectedTrade && (

          <TradeDetailModal
            selectedDate={
              selectedTrade.date
            }
            trades={filteredTrades.filter(
              (trade) =>
                trade.date ===
                selectedTrade.date
            )}
            onClose={
              handleCloseModal
            }
          />
        )}


        {/* ================================================= */}
        {/* ADD TRADE MODAL */}
        {/* ================================================= */}

<AddTradeModal
  open={isAddTradeOpen}
  onClose={() =>
    setIsAddTradeOpen(false)
  }
  accountOptions={accountOptions}
  manualOpenPositions={manualOpenPositions}
/>

      </section>
    </main>

  </ProtectedRoute>
  );
}