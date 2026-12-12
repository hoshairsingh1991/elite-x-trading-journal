import { Trade } from "@/types/trade";

import {
  getCurrencySymbol,
} from "@/lib/fx/currencyFormatting";

import AssetIcon from "@/components/common/AssetIcon";

import {
  groupTradesByLogicalOrder,
  summarizeLogicalTradeGroup,
} from "@/lib/trades/calculateLogicalTradeCount";

interface OpenPositionsCardProps {
  trades: Trade[];
}

export default function OpenPositionsCard({
  trades,
}: OpenPositionsCardProps) {
  // =================================================
  // OPEN LOGICAL POSITIONS
  // =================================================

  const openPositions = groupTradesByLogicalOrder(
    trades.filter(
      (trade) =>
        trade.isOpen ||
        trade.status === "OPEN"
    )
  )
    .flatMap((orderGroup) => {
      // Keep different instruments separate,
      // even when they share the same broker order ID.
      const instrumentGroups = new Map<string, Trade[]>();

      for (const trade of orderGroup.trades) {
        const contractKey = trade.contractKey
          ?.trim()
          .toUpperCase();

        const instrumentKey = contractKey
          ? `contract:${contractKey}`
          : `trade:${trade.id}`;

        const existing =
          instrumentGroups.get(instrumentKey) ?? [];

        existing.push(trade);

        instrumentGroups.set(
          instrumentKey,
          existing
        );
      }

      return Array.from(
        instrumentGroups.entries()
      ).map(([instrumentKey, groupedTrades]) => {
        const group = {
          key: `${orderGroup.key}:${instrumentKey}`,
          trades: groupedTrades,
          representativeTrade: groupedTrades[0],
        };

        const summary =
          summarizeLogicalTradeGroup(group);

        // Use the most recent opening activity
        // within this logical position.
        const activityTimestamp = groupedTrades.reduce(
          (latestTimestamp, candidate) => {
            const activityDate =
              candidate.openedAt ?? candidate.date;

            const timestamp = activityDate
              ? new Date(activityDate).getTime()
              : 0;

            return Number.isFinite(timestamp)
              ? Math.max(latestTimestamp, timestamp)
              : latestTimestamp;
          },
          0
        );

        return {
          group,
          trade: group.representativeTrade,
          summary,
          activityTimestamp,
        };
      });
    })
    .sort(
      (a, b) =>
        b.activityTimestamp - a.activityTimestamp
    );

  function formatQuantity(
    quantity: number
  ) {
    if (quantity >= 1000) {
      return (
        quantity / 1000
      ).toFixed(1).replace(
        ".0",
        ""
      ) + "K";
    }

    return quantity.toString();
  }

function isOptionTrade(trade: Trade): boolean {
  const assetType =
    (trade.assetType ?? "").trim().toUpperCase();

  return ["OPTION", "OPTIONS", "OPT"].includes(assetType);
}

function getOptionType(
  trade: Trade
): "CALL" | "PUT" | null {
  const contractInformation = [
    trade.contractKey ?? "",
    trade.contract ?? "",
  ]
    .join(" ")
    .toUpperCase();

  const hasCall =
    /(?:^|[^A-Z0-9])(?:C|CALLS?)(?=$|[^A-Z0-9])/
      .test(contractInformation);

  const hasPut =
    /(?:^|[^A-Z0-9])(?:P|PUTS?)(?=$|[^A-Z0-9])/
      .test(contractInformation);

  if (hasCall === hasPut) {
    return null;
  }

  return hasCall ? "CALL" : "PUT";
}

function getPositionLabel(trade: Trade) {
  if (isOptionTrade(trade)) {
    return getOptionType(trade) ?? "OPTION";
  }

  return trade.side;
}

  return (
    <div
      className="
        relative
        z-50
        h-[205px]
        overflow-hidden
        rounded-[8px]
        border
        border-white/[0.06]
        bg-[#0b1220]
        backdrop-blur-xl
        transition-all
        duration-300
        hover:-translate-y-1
        hover:border-white/[0.12]
        hover:bg-[#0b0c1e]
        hover:shadow-[0_12px_30px_rgba(0,0,0,0.35)]
      "
    >
      {/* ================================================= */}
      {/* HEADER */}
      {/* ================================================= */}

      <div
  className="
    relative
    left-4
    top-2
    px-4
    pt-4
  "
>
        <div className="flex items-center justify-between">
          <h3
            className="
              text-[14px]
              font-semibold
              text-white
            "
          >
            Open Positions ({openPositions.length})
          </h3>
        </div>
      </div>

{/* ================================================= */}
{/* TABLE */}
{/* ================================================= */}

<div
  className="
    relative
    left-1
    top-2
    mt-5
  "
>
<div
  className="
    relative
    left-1
    top-1
    mx-auto
    w-[95%]
    overflow-hidden
    rounded-[6px]
    border
    border-white/[0.05]
  "
>

{/* --------------------------------------------- */}
{/* HEADER ROW */}
{/* --------------------------------------------- */}

<div
  className="
    border-b
    border-white/[0.06]
  "
>
  <div
    className="
      relative
      left-1
      mx-auto
      w-[92%]
      grid
      grid-cols-4
      items-center
      h-[20px]
      text-[9px]
      font-semibold
      uppercase
      tracking-[0.1em]
      text-slate-500
    "
  >
    <div className="relative left-6 top-0.5">
      Symbol
    </div>

<div className="relative left-8 top-0.5">
  Side
</div>

<div className="relative top-0.5 text-center">
  Size
</div>

<div className="relative left-[10px] top-0.5 whitespace-nowrap text-right">
  Commission
</div>
  </div>
</div>


{/* --------------------------------------------- */}
{/* DATA ROWS */}
{/* --------------------------------------------- */}

<div
  className="
    max-h-[140px]
    overflow-y-auto
    overflow-x-hidden
    [scrollbar-width:none]
    [&::-webkit-scrollbar]:hidden
  "
>
  {openPositions.length === 0 ? (
    <div
      className="
        flex
        h-[72px]
        items-center
        justify-center
        text-[12px]
        text-slate-500
      "
    >
      No open positions
    </div>
  ) : (
openPositions.map((position) => {
  const {
    group,
    trade,
    summary,
  } = position;

  const totalCommission =
    Math.abs(
      Number(summary.entryFees ?? 0) +
      Number(summary.exitFees ?? 0)
    );

  return (
    <div
      key={group.key}
          className="
            relative
            left-1
            mx-auto
            w-[92%]
            grid
            grid-cols-4
            items-center
            h-[28px]
            border-b
            border-white/[0.04]
transition-all
duration-200
ease-[cubic-bezier(0.22,1,0.36,1)]
last:border-b-0
hover:-translate-y-[1px]
hover:scale-[1.002]
hover:bg-white/[0.028]
hover:shadow-[0_4px_14px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.035)]
          "
        >
          {/* ----------------------------------- */}
          {/* SYMBOL */}
          {/* ----------------------------------- */}

          <div
            className="
              relative
              left-2
              flex
              min-w-0
              items-center
              gap-2
            "
          >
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

            <span
              className="
                min-w-0
                truncate
                text-[12px]
                font-medium
                text-slate-300
              "
            >
              {trade.ticker}
            </span>
          </div>

          {/* ----------------------------------- */}
          {/* SIDE */}
          {/* ----------------------------------- */}

          <div
            className={`
              relative
              left-8
              text-[11px]
              font-medium
${
  isOptionTrade(trade)
    ? getOptionType(trade) === "CALL"
      ? "text-cyan-400"
      : getOptionType(trade) === "PUT"
        ? "text-amber-400"
        : "text-slate-400"
    : trade.side === "LONG"
      ? "text-emerald-400"
      : "text-red-400"
}
            `}
          >
            {getPositionLabel(
              trade
            )}
          </div>

          {/* ----------------------------------- */}
          {/* SIZE */}
          {/* ----------------------------------- */}

<div
  className="
    text-center
    text-[11px]
    tabular-nums
    text-slate-300
  "
>
{formatQuantity(
  Number(summary.quantity ?? 0)
)}
</div>

          {/* ----------------------------------- */}
          {/* COMMISSION */}
          {/* ----------------------------------- */}

          <div
            className="
              whitespace-nowrap
              text-right
              text-[11px]
              font-semibold
              tabular-nums
              text-slate-300
            "
          >
            {getCurrencySymbol(
              trade.feeCurrency ?? trade.currency
            )}
            {totalCommission.toFixed(2)}
          </div>
        </div>
      );
    })
  )}
</div>
  </div>
</div>
      </div>

  );
}