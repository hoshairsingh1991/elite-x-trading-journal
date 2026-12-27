"use client";

import type { LucideIcon } from "lucide-react";

import { useEffect, useState } from "react";

import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  Landmark,
  Link2,
  RefreshCw,
} from "lucide-react";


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
  description?: string;
  footer?: string;
  titleValueGap?: boolean;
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
  description,
  footer,
  titleValueGap,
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

      <div
  className={`min-w-0 ${
    titleValueGap ? "flex flex-col gap-1" : ""
  }`}
>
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

        {description && (
          <p className="mt-0.5 text-[10px] text-slate-400">
            {description}
          </p>
        )}

        {footer && (
          <p className="mt-1 text-[10px] text-slate-500">
            {footer}
          </p>
        )}
      </div>
    </div>
  );
}

export default function BrokerSyncOverview({
  connections,
  isSyncing,
  onSyncNow,
}: BrokerSyncOverviewProps) {

  const [nextSyncWindow, setNextSyncWindow] = useState<{
    windowStart: string;
    windowEnd: string;
  } | null>(null);

  const [scheduleError, setScheduleError] = useState(false);
  const [isScheduleLoading, setIsScheduleLoading] = useState(true);

  useEffect(() => {
    let isActive = true;

    const loadSchedule = async () => {
      try {
        const response = await fetch("/api/cron/schedule", {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Failed to load automatic sync schedule.");
        }

        const data: unknown = await response.json();

        if (
          typeof data !== "object" ||
          data === null ||
          !("windowStart" in data) ||
          !("windowEnd" in data) ||
          typeof data.windowStart !== "string" ||
          typeof data.windowEnd !== "string" ||
          !Number.isFinite(Date.parse(data.windowStart)) ||
          !Number.isFinite(Date.parse(data.windowEnd))
        ) {
          throw new Error("Invalid automatic sync schedule response.");
        }

        if (isActive) {
          setNextSyncWindow({
            windowStart: data.windowStart,
            windowEnd: data.windowEnd,
          });

          setScheduleError(false);
        }
      } catch (error) {
        if (isActive) {
          console.error("FAILED TO LOAD SYNC SCHEDULE:", error);
          setNextSyncWindow(null);
          setScheduleError(true);
        }
      } finally {
        if (isActive) {
          setIsScheduleLoading(false);
        }
      }
    };

    void loadSchedule();

    const intervalId = window.setInterval(() => {
      void loadSchedule();
    }, 60_000);

    return () => {
      isActive = false;
      window.clearInterval(intervalId);
    };
  }, []);

  function formatSyncWindow(
  windowStart: string,
  windowEnd: string
) {
  const start = new Date(windowStart);
  const end = new Date(windowEnd);

  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Toronto",
  });

  const startFormatted = timeFormatter.format(start);
  const endFormatted = timeFormatter.format(end);

  const [startClock, startPeriod] = startFormatted.split(" ");
  const [endClock, endPeriod] = endFormatted.split(" ");

  const timeLabel =
    startPeriod === endPeriod
      ? `${startClock}–${endClock} ${endPeriod}`
      : `${startFormatted}–${endFormatted}`;

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Toronto",
  }).format(start);

  return {
    timeLabel,
    dateLabel,
  };
}

  const activeConnections = connections.filter(
    (connection) => connection.is_active === true
  );

  const connectedCount = activeConnections.length;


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


  const lastSuccessfulSyncAt = getLatestSync(
    connections,
    true
  );

const nextSyncDisplay = nextSyncWindow
  ? formatSyncWindow(
      nextSyncWindow.windowStart,
      nextSyncWindow.windowEnd
    )
  : null;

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
<Landmark className="h-7 w-7 text-blue-400" strokeWidth={1.8} />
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
  titleValueGap
/>

<SummaryCard
  title="Sync Status"
  value={syncStatus}
  icon={RefreshCw}
  tone={syncTone}
  titleValueGap
/>

<SummaryCard
  title="Next Auto Sync"
  value={
    isScheduleLoading
      ? "Loading..."
      : scheduleError || !nextSyncDisplay
        ? "Unavailable"
        : nextSyncDisplay.timeLabel
  }
  icon={Clock3}
  tone="cyan"
description={
  isScheduleLoading
    ? "Checking schedule..."
    : scheduleError || !nextSyncDisplay
      ? "Automatic schedule unavailable"
      : `${nextSyncDisplay.dateLabel} · ET · Scheduled window`
}
/>

<SummaryCard
  title="Last Successful Sync"
  value={formatDateTime(lastSuccessfulSyncAt)}
  icon={CalendarDays}
  tone="violet"
  titleValueGap
/>

      </div>
    </div>
  );
}