"use client";

import {
  Trade,
} from "@/types/trade";

import {
  getCurrencySymbol,
} from "@/lib/fx/currencyFormatting";

import {
  groupTradesByLogicalOrder,
  summarizeLogicalTradeGroup,
} from "@/lib/trades/calculateLogicalTradeCount";

interface DailyReviewSecondaryMetricsProps {
  selectedTrades: Trade[];
  activityTrades: Trade[];
  reportingCurrency: string;
}

interface SecondaryMetricCardProps {
  title: string;
  value: string;
  subtitle: string;

  valueColor?:
    | "default"
    | "green"
    | "red"
    | "blue";

  subtitleColor?:
    | "default"
    | "green"
    | "red";
}

function SecondaryMetricCard({
  title,
  value,
  subtitle,
  valueColor = "default",
  subtitleColor = "default",
}: SecondaryMetricCardProps) {

  const valueClasses = {
    default:
      "text-slate-100",
    green:
      "text-emerald-400",
    red:
      "text-red-400",
    blue:
      "text-blue-400",
  };

  const subtitleColorClasses = {
  default: "text-slate-500",
  green: "text-emerald-400",
  red: "text-red-400",
};

  return (
    <div
      className="
        relative
        h-[80px]
        overflow-hidden
        rounded-[8px]
        border
        border-white/[0.06]
        bg-[#0b1220]
        px-4
        py-3
        transition-all
        duration-200
        hover:-translate-y-[2px]
        hover:z-10
        hover:border-cyan-500/20
        hover:shadow-[0_0_20px_rgba(34,211,238,0.08)]
      "
    >

      {/* ================================================= */}
      {/* TITLE */}
      {/* ================================================= */}

      <div
        className="
          absolute
          left-0
          right-0
          top-2.5
          translate-x-2.5
        "
      >
        <p
          className="
            text-[10px]
            font-medium
            text-slate-500
          "
        >
          {title}
        </p>
      </div>

      {/* ================================================= */}
      {/* VALUE */}
      {/* ================================================= */}

      <div
        className={`
          absolute
          left-0
          right-0
          top-[34px]
          translate-x-2.5
          truncate
          text-[18px]
          font-bold
          leading-none
          tracking-tight
          ${valueClasses[valueColor]}
        `}
      >
        {value}
      </div>

      {/* ================================================= */}
      {/* SUBTITLE */}
      {/* ================================================= */}

<div
  className={`
    absolute
    bottom-2.5
    left-0
    right-0
    translate-x-2.5
    truncate
    text-[10px]
    leading-none
    ${subtitleColorClasses[subtitleColor]}
  `}
>
        {subtitle}
      </div>

    </div>
  );
}

function formatCurrency(
  value: number,
  currency: string
) {
  const symbol =
    getCurrencySymbol(currency);

  return `${value >= 0 ? "+" : "-"}${symbol}${Math.abs(value).toFixed(2)}`;
}

function formatVolume(
  value: number
) {
  return new Intl.NumberFormat(
    "en-US",
    {
      maximumFractionDigits: 0,
    }
  ).format(
    Math.abs(value)
  );
}

export default function DailyReviewSecondaryMetrics({
  selectedTrades,
  activityTrades,
  reportingCurrency,
}: DailyReviewSecondaryMetricsProps) {

  /*
   * -------------------------------------------------------
   * CLOSED TRADES
   *
   * Used exclusively for realized performance.
   * -------------------------------------------------------
   */

  const closedTrades =
    selectedTrades.filter(
      (trade) =>
        !trade.isOpen &&
        trade.status !== "OPEN"
    );

const closedLogicalTradeSummaries =
  groupTradesByLogicalOrder(closedTrades)
    .map((group) => ({
      ticker:
        group.representativeTrade.ticker ||
        "Unknown",

      ...summarizeLogicalTradeGroup(group),
    }))
    .filter(
      (summary) => !summary.isOpen
    );

  /*
   * -------------------------------------------------------
   * BASIC PERFORMANCE
   * -------------------------------------------------------
   */

const totalTrades =
  closedLogicalTradeSummaries.length;

  const netPnL =
    closedTrades.reduce(
      (sum, trade) =>
        sum +
        Number(trade.pnl || 0),
      0
    );

  const totalFees =
    closedTrades.reduce(
      (sum, trade) =>
        sum +
        Number(trade.fees || 0),
      0
    );

  /*
   * Existing trade.pnl is treated as the canonical
   * net trade result, matching DailyReviewKpis.
   */
  const grossPnL =
    netPnL +
    totalFees;

  /*
   * -------------------------------------------------------
   * BEST / WORST TRADE
   * -------------------------------------------------------
   */

const sortedLogicalTrades =
  [...closedLogicalTradeSummaries].sort(
    (a, b) => {
      const pnlDifference =
        b.pnl - a.pnl;

      if (pnlDifference !== 0) {
        return pnlDifference;
      }

      return a.ticker.localeCompare(b.ticker);
    }
  );

const bestTrade =
  sortedLogicalTrades[0] ?? null;

const worstTrade =
  sortedLogicalTrades[
    sortedLogicalTrades.length - 1
  ] ?? null;

  /*
   * -------------------------------------------------------
   * WINNERS / LOSERS
   * -------------------------------------------------------
   */

const winningTrades =
  closedLogicalTradeSummaries.filter(
    (summary) => summary.status === "WIN"
  );

const losingTrades =
  closedLogicalTradeSummaries.filter(
    (summary) => summary.status === "LOSS"
  );

const averageWinner =
  winningTrades.length > 0
    ? winningTrades.reduce(
        (sum, summary) =>
          sum + summary.pnl,
        0
      ) / winningTrades.length
    : null;

const averageLoser =
  losingTrades.length > 0
    ? losingTrades.reduce(
        (sum, summary) =>
          sum + summary.pnl,
        0
      ) / losingTrades.length
    : null;

  /*
   * -------------------------------------------------------
   * TOTAL VOLUME
   *
   * Includes open and closed trading activity.
   * Does not represent realized performance.
   * -------------------------------------------------------
   */

  const totalVolume =
    activityTrades.reduce(
      (sum, trade) =>
        sum +
        Math.abs(
          Number(trade.quantity || 0)
        ),
      0
    );

  /*
   * -------------------------------------------------------
   * FEE / GROSS P&L
   * -------------------------------------------------------
   */

const feeGrossRatio =
  grossPnL > 0 && totalFees >= 0
    ? (totalFees / grossPnL) * 100
    : null;

  /*
   * -------------------------------------------------------
   * EXPECTANCY
   *
   * DailyReview-level expectancy:
   * total net P&L / closed trades.
   * -------------------------------------------------------
   */

  const averagePnLPerTrade =
    totalTrades > 0
      ? netPnL / totalTrades
      : null;

  const cards: SecondaryMetricCardProps[] = [
{
  title:
    "Best Trade",

  value:
    bestTrade
      ? bestTrade.ticker
      : "—",

  subtitle:
    bestTrade
      ? formatCurrency(
          Number(bestTrade.pnl || 0),
          reportingCurrency
        )
      : "No trades",

  valueColor:
    "default",

  subtitleColor:
    bestTrade?.status === "WIN"
      ? "green"
      : bestTrade?.status === "LOSS"
        ? "red"
        : "default",
},

{
  title:
    "Worst Trade",

  value:
    worstTrade
      ? worstTrade.ticker
      : "—",

  subtitle:
    worstTrade
      ? formatCurrency(
          Number(worstTrade.pnl || 0),
          reportingCurrency
        )
      : "No trades",

  valueColor:
    "default",

  subtitleColor:
    worstTrade?.status === "LOSS"
      ? "red"
      : worstTrade?.status === "WIN"
        ? "green"
        : "default",
},

    {
      title:
        "Avg. Winner",

      value:
        averageWinner != null
          ? formatCurrency(
              averageWinner,
              reportingCurrency
            )
          : "—",

      subtitle:
        winningTrades.length > 0
          ? `${winningTrades.length} winners`
          : "No winners",

      valueColor:
        "green",
    },

    {
      title:
        "Avg. Loser",

      value:
        averageLoser != null
          ? formatCurrency(
              averageLoser,
              reportingCurrency
            )
          : "—",

      subtitle:
        losingTrades.length > 0
          ? `${losingTrades.length} losers`
          : "No losers",

      valueColor:
        "red",
    },

    {
      title:
        "Total Volume",

      value:
        formatVolume(totalVolume),

      subtitle:
        "shares/contracts",

      valueColor:
        "default",
    },

    {
      title:
        "Fee / Gross P&L",

      value:
        feeGrossRatio != null
          ? `${feeGrossRatio.toFixed(1)}%`
          : "—",

      subtitle:
        feeGrossRatio != null
          ? "trading cost ratio"
          : "not meaningful",

      valueColor:
        feeGrossRatio != null &&
        feeGrossRatio >= 20
          ? "red"
          : "default",
    },

    {
      title:
        "Avg. P&L / Trade",

      value:
        averagePnLPerTrade != null
          ? formatCurrency(
              averagePnLPerTrade,
              reportingCurrency
            )
          : "—",

      subtitle:
        "realized average",

      valueColor:
        averagePnLPerTrade == null
          ? "default"
          : averagePnLPerTrade >= 0
            ? "green"
            : "red",
    },
  ];

  return (
    <div
      className="
        flex
        justify-center
      "
    >

      <div
        className="
          w-[98%]
        "
      >

        <div
          className="
            grid
            grid-cols-7
            gap-3.5
          "
        >

          {cards.map(
            (card) => (
<SecondaryMetricCard
  key={card.title}
  title={card.title}
  value={card.value}
  subtitle={card.subtitle}
  valueColor={
    card.valueColor ??
    "default"
  }
  subtitleColor={
    card.subtitleColor ??
    "default"
  }
/>
            )
          )}

        </div>

      </div>

    </div>
  );
}