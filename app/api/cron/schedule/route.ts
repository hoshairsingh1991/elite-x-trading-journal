import vercelConfig from "../../../../vercel.json";

export const dynamic = "force-dynamic";

const EXECUTION_WINDOW_MS = 60 * 60 * 1000;

function getScheduledUtcHours(): number[] {
  const schedules = vercelConfig.crons ?? [];

  if (schedules.length === 0) {
    throw new Error("No cron schedules configured.");
  }

  return schedules.map(({ schedule }) => {
    const match = /^0\s+(\d{1,2})\s+\*\s+\*\s+\*$/.exec(
      schedule
    );

    if (!match) {
      throw new Error(`Unsupported cron schedule: ${schedule}`);
    }

    const hour = Number(match[1]);

    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      throw new Error(`Invalid UTC cron hour: ${hour}`);
    }

    return hour;
  });
}

function getNextExecutionWindow(now: Date) {
  const hours = getScheduledUtcHours();

  const todayUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  const candidates = hours.flatMap((hour) =>
    [0, 1].map((dayOffset) => {
      const start = new Date(
        todayUtc +
          dayOffset * 24 * 60 * 60 * 1000 +
          hour * 60 * 60 * 1000
      );

      return {
        start,
        end: new Date(start.getTime() + EXECUTION_WINDOW_MS),
      };
    })
  );

  const nextWindow = candidates
    .filter((window) => window.end.getTime() > now.getTime())
    .sort(
      (a, b) =>
        a.start.getTime() - b.start.getTime()
    )[0];

  if (!nextWindow) {
    throw new Error("Unable to calculate next cron window.");
  }

  return nextWindow;
}

export async function GET() {
  try {
    const window = getNextExecutionWindow(new Date());

    return Response.json(
      {
        windowStart: window.start.toISOString(),
        windowEnd: window.end.toISOString(),
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("CRON SCHEDULE ERROR:", error);

    return Response.json(
      {
        success: false,
        error: "Unable to determine next automatic sync.",
      },
      { status: 500 }
    );
  }
}