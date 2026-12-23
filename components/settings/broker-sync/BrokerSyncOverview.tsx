"use client";

import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  Link2,
  RefreshCw,
} from "lucide-react";

import VendorIcon from "@/components/common/VendorIcon";

type BrokerConnectionSummary = {
  broker: string | null;
  is_active: boolean | null;
  last_sync_at: string | null;
  last_sync_status: string | null;
};

type SummaryTone = "blue" | "green" | "cyan" | "violet" | "amber" | "red" | "slate";

interface BrokerSyncOverviewProps {
  connections: BrokerConnectionSummary[];
  isSyncing: boolean;
  onSyncNow: () => Promise<void>;
}

interface SummaryCardProps {
  title: string;
  value: string;
  icon: LucideIcon;
  tone: SummaryTone;
}

const toneStyles: Record<
  SummaryTone,
  { icon: string; background: string }
> = {
  blue: {
    icon: "text-blue-400",
    background: "bg-blue-500/10",
  },
  green: {
    icon: "text-emerald-400",
    background: "bg-emerald-500/10",
  },
  cyan: {
    icon: "text-cyan-400",
    background: "bg-cyan-500/10",
  },
  violet: {
    icon: "text-violet-400",
    background: "bg-violet-500/10",
  },
  amber: {
    icon: "text-amber-400",
    background: "bg-amber-500/10",
  },
  red: {
    icon: "text-red-400",
    background: "bg-red-500/10",
  },
  slate: {
    icon: "text-slate-400",
    background: "bg-slate-500/10",
  },
};

function formatDateTime(value: string | null): string {
  if (!value) return "Never";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);

  const timeLabel = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);

  return `${dateLabel} · ${timeLabel}`;
}

function getLatestSync(
  connections: BrokerConnectionSummary[],
  successfulOnly = false
): string | null {
  const timestamps = connections
    .filter((connection) =>
      successfulOnly
        ? connection.last_sync_status === "success"
        : true
    )
    .map((connection) => connection.last_sync_at)
.filter(
  (value): value is string =>
    typeof value === "string" &&
    value.length > 0 &&
    Number.isFinite(Date.parse(value))
);

  if (timestamps.length === 0) return null;

  return timestamps.reduce((latest, current) =>
    Date.parse(current) > Date.parse(latest)
      ? current
      : latest
  );
}

function SummaryCard({
  title,
  value,
  icon: Icon,
  tone,
}: SummaryCardProps) {
  const style = toneStyles[tone];

return (
  <div
    style={{
      borderRadius: "8px",
      padding: "10px 12px",
    }}
    className="
      flex
      min-w-0
      items-center
      gap-3
      border
      border-white/[0.08]
      bg-[#081321]
    "
  >
      <div
        className={`
          flex
          h-10
          w-10
          shrink-0
          items-center
          justify-center
          rounded-[8px]
          ${style.background}
        `}
      >
        <Icon
          className={`h-6 w-6 ${style.icon}`}
          strokeWidth={2.2}
        />
      </div>

      <div className="min-w-0">
        <p className="text-[11px] font-medium text-slate-400">
          {title}
        </p>

        <p
          className="
            truncate
            text-[15px]
            font-semibold
            leading-5
            text-white
          "
        >
          {value}
        </p>
      </div>
    </div>
  );
}

export default function BrokerSyncOverview({
  connections,
  isSyncing,
  onSyncNow,
}: BrokerSyncOverviewProps) {
  const activeConnections = connections.filter(
    (connection) => connection.is_active === true
  );

  const connectedCount = activeConnections.length;

  const brokerNames = Array.from(
    new Set(
      connections
        .map((connection) => connection.broker?.trim())
        .filter((broker): broker is string => Boolean(broker))
    )
  );

  const singleBroker =
    brokerNames.length === 1 ? brokerNames[0] : null;

  const hasSyncErrors = activeConnections.some(
    (connection) => connection.last_sync_status === "error"
  );

  const allSyncsSuccessful =
    activeConnections.length > 0 &&
    activeConnections.every(
      (connection) => connection.last_sync_status === "success"
    );

  let syncStatus = "Not Connected";
  let syncTone: SummaryTone = "slate";

  if (connectedCount > 0) {
    if (hasSyncErrors) {
      syncStatus = "Attention";
      syncTone = "red";
    } else if (allSyncsSuccessful) {
      syncStatus = "Healthy";
      syncTone = "green";
    } else {
      syncStatus = "Pending";
      syncTone = "amber";
    }
  }

  const lastSyncAt = getLatestSync(connections);
  const lastSuccessfulSyncAt = getLatestSync(
    connections,
    true
  );

  return (
    <div className="flex w-full flex-col gap-3">

      {/* OVERVIEW HEADER */}

      <div
        className="
          flex
          min-h-[64px]
          flex-col
          gap-4
          rounded-[8px]
          border
          border-white/[0.08]
          bg-[#08111f]
          px-4
          py-3
          shadow-[0_8px_24px_rgba(0,0,0,0.18)]
          xl:flex-row
          xl:items-center
          xl:justify-between
        "
      >
        {/* BROKER IDENTITY */}

        <div className="relative left-[8px] flex min-w-0 items-center gap-3">
          <div
            className="
              flex
              h-11
              w-11
              shrink-0
              items-center
              justify-center
              rounded-[8px]
              border
              border-white/[0.06]
              bg-black/30
            "
          >
            {singleBroker ? (
              <VendorIcon
                vendor={singleBroker}
                size="lg"
              />
            ) : (
              <Link2 className="h-7 w-7 text-blue-400" />
            )}
          </div>

          <div className="min-w-0">
            <h1 className="text-[18px] font-semibold tracking-tight text-white">
              Broker Sync
            </h1>

            <p className="text-[11px] text-slate-400">
              Manage broker integrations, Flex Web Service credentials, and execution synchronization.
            </p>
          </div>
        </div>

        {/* HEADER ACTIONS */}

        <div
          className="
            flex
            flex-wrap
            items-center
            gap-3
            xl:justify-end
          "
        >
          {/* CONNECTION COUNT */}

<div
  style={{
    borderRadius: "8px",
    padding: "6px 10px",
  }}
  className="
    relative
    left-[-18px]
    inline-flex
    h-9
    items-center
    gap-2
    border
    border-emerald-500/20
    bg-emerald-500/[0.08]
    text-[12px]
    font-semibold
    text-emerald-300
  "
>
            <CheckCircle2 className="h-[17px] w-[17px]" />

            {connectedCount} Connected
          </div>

         <div className="relative left-[-14px] hidden h-8 w-px bg-white/10 md:block" />

          {/* LAST SYNC */}

          <div className="relative left-[-16px] flex items-center gap-3">
            <CalendarDays className="h-[19px] w-[19px] shrink-0 text-slate-400" />

            <div>
              <p className="text-[10px] text-slate-400">
                Last Sync (All)
              </p>

              <p className="whitespace-nowrap text-[12px] font-semibold text-white">
                {formatDateTime(lastSyncAt)}
              </p>
            </div>
          </div>

          {/* SYNC BUTTON */}

<button
  type="button"
  onClick={onSyncNow}
  disabled={isSyncing || connectedCount === 0}
  style={{
    borderRadius: "8px",
    padding: "6px 10px",
  }}
  className="
    relative
    left-[-12px]
    inline-flex
    h-9
    items-center
    justify-center
    gap-2
    border
    border-blue-400/20
    bg-blue-600
    text-[12px]
    font-semibold
    text-white
    transition-colors
    hover:bg-blue-500
    disabled:cursor-not-allowed
    disabled:opacity-50
  "
>
  <RefreshCw
    className={`h-4 w-4 ${
      isSyncing ? "animate-spin" : ""
    }`}
  />

  {isSyncing ? "Syncing..." : "Sync Now"}
</button>
        </div>
      </div>

      {/* SUMMARY CARDS */}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">

        <SummaryCard
          title="Connected Accounts"
          value={String(connectedCount)}
          icon={Link2}
          tone="blue"
        />

        <SummaryCard
          title="Sync Status"
          value={syncStatus}
          icon={RefreshCw}
          tone={syncTone}
        />

        <SummaryCard
          title="Next Sync"
          value="Manual Only"
          icon={Clock3}
          tone="cyan"
        />

        <SummaryCard
          title="Last Successful Sync"
          value={formatDateTime(lastSuccessfulSyncAt)}
          icon={CalendarDays}
          tone="violet"
        />

      </div>
    </div>
  );
}