/**
 * Shared day / week / month windows for admin KPI dashboards.
 */

import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { cookies } from "next/headers";
import { ADMIN_TZ_COOKIE, normalizeTimeZone, zonedDaysAgo, zonedStartOfToday } from "@/lib/admin/zonedTime";
import { telemetryWindowCounts } from "@/lib/telemetry/dailyCounts";

/**
 * The timezone to bucket days in: an explicit one if given, else the admin's
 * (cookie set by the admin layout). Outside a request, or inside a cached scope
 * where cookies are unavailable, it quietly stays undefined so the server
 * clock is used.
 */
async function resolveTimeZone(tz?: string): Promise<string | undefined> {
  if (tz) return normalizeTimeZone(tz);
  try {
    const value = (await cookies()).get(ADMIN_TZ_COOKIE)?.value;
    return value ? normalizeTimeZone(decodeURIComponent(value)) : undefined;
  } catch {
    return undefined;
  }
}

export type PeriodWindows = {
  now: Date;
  today: Date;
  yesterday: Date;
  d7: Date;
  d14: Date;
  d30: Date;
  d60: Date;
};

export type PeriodCounts = {
  day: number;
  week: number;
  month: number;
  dayPrev: number;
  weekPrev: number;
  monthPrev: number;
};

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function daysAgo(n: number, from = new Date()): Date {
  const d = new Date(from);
  d.setDate(d.getDate() - n);
  return startOfDay(d);
}

/**
 * Day windows. Without `tz` the boundaries follow the server clock (UTC on
 * Vercel); with an IANA zone they follow that calendar, so an admin's "today"
 * starts at their own midnight.
 */
export function getPeriodWindows(now = new Date(), tz?: string): PeriodWindows {
  if (tz) {
    return {
      now,
      today: zonedStartOfToday(now, tz),
      yesterday: zonedDaysAgo(1, now, tz),
      d7: zonedDaysAgo(7, now, tz),
      d14: zonedDaysAgo(14, now, tz),
      d30: zonedDaysAgo(30, now, tz),
      d60: zonedDaysAgo(60, now, tz),
    };
  }
  const today = startOfDay(now);
  return {
    now,
    today,
    yesterday: daysAgo(1, now),
    d7: daysAgo(7, now),
    d14: daysAgo(14, now),
    d30: daysAgo(30, now),
    d60: daysAgo(60, now),
  };
}

/** Start of the calendar day `n` days ago in the admin's timezone. */
export async function adminDaysAgo(n: number, now = new Date()): Promise<Date> {
  const tz = await resolveTimeZone();
  return tz ? zonedDaysAgo(n, now, tz) : daysAgo(n, now);
}

export function emptyPeriodCounts(): PeriodCounts {
  return { day: 0, week: 0, month: 0, dayPrev: 0, weekPrev: 0, monthPrev: 0 };
}

export function addPeriodCounts(a: PeriodCounts, b: PeriodCounts): PeriodCounts {
  return {
    day: a.day + b.day,
    week: a.week + b.week,
    month: a.month + b.month,
    dayPrev: a.dayPrev + b.dayPrev,
    weekPrev: a.weekPrev + b.weekPrev,
    monthPrev: a.monthPrev + b.monthPrev,
  };
}

type Countable = {
  countDocuments: (filter: Record<string, unknown>) => Promise<number> | number;
  aggregate?: unknown;
};

/**
 * Count documents with a `createdAt` field across today / 7d / 30d and prior windows.
 *
 * Ensures the database connection itself, rather than assuming the caller got
 * there first. Every caller passes a Mongoose model, and these are routinely
 * invoked inside a Promise.all where ordering is not guaranteed — with
 * bufferCommands:false that raced the connection and failed on cold starts.
 * dbConnect() is cached, so this costs nothing once connected.
 */
export async function periodDocumentCounts(
  model: Countable,
  baseFilter: Record<string, unknown> = {},
  tz?: string
): Promise<PeriodCounts> {
  await dbConnect();
  const w = getPeriodWindows(new Date(), await resolveTimeZone(tz));

  // Plain telemetry counts can share the same settled-day summaries as the
  // Analytics page. Property/identity filters keep their original raw query.
  const event = baseFilter.event;
  const eventList = typeof event === "string" ? [event]
    : event && typeof event === "object" && Object.keys(event).length === 1 && "$in" in event && Array.isArray(event.$in) && event.$in.every(v => typeof v === "string") ? event.$in : undefined;
  const isHumanFilter = baseFilter.isBot && typeof baseFilter.isBot === "object"
    && Object.keys(baseFilter.isBot).length === 1 && "$ne" in baseFilter.isBot && baseFilter.isBot.$ne === true;
  if (model === TelemetryEvent && Object.keys(baseFilter).every(k => k === "event" || k === "isBot")
    && (event === undefined || eventList) && (baseFilter.isBot === undefined || isHumanFilter)) {
    const counts = await telemetryWindowCounts([
      { key: "day", from: w.today, to: w.now },
      { key: "week", from: w.d7, to: w.now },
      { key: "month", from: w.d30, to: w.now },
      { key: "dayPrev", from: w.yesterday, to: w.today },
      { key: "weekPrev", from: w.d14, to: w.d7 },
      { key: "monthPrev", from: w.d60, to: w.d30 },
    ], !isHumanFilter, w.now);
    const result = emptyPeriodCounts();
    for (const key of Object.keys(result) as Array<keyof PeriodCounts>) {
      result[key] = [...(counts.get(key) ?? [])]
        .reduce((sum, [name, count]) => sum + (!eventList || eventList.includes(name) ? count : 0), 0);
    }
    return result;
  }

  const maybeAggregate = (model as { aggregate?: (pipeline: unknown[]) => Promise<unknown[]> }).aggregate;
  if (typeof maybeAggregate === "function") {
    try {
      const rows = (await maybeAggregate.call(model, [
        { $match: { ...baseFilter, createdAt: { $gte: w.d60 } } },
        {
          $group: {
            _id: null,
            day: { $sum: { $cond: [{ $gte: ["$createdAt", w.today] }, 1, 0] } },
            week: { $sum: { $cond: [{ $gte: ["$createdAt", w.d7] }, 1, 0] } },
            month: { $sum: { $cond: [{ $gte: ["$createdAt", w.d30] }, 1, 0] } },
            dayPrev: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$createdAt", w.yesterday] },
                      { $lt: ["$createdAt", w.today] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            weekPrev: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$createdAt", w.d14] },
                      { $lt: ["$createdAt", w.d7] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            monthPrev: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$createdAt", w.d60] },
                      { $lt: ["$createdAt", w.d30] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])) as Array<Record<string, number>>;

      const res = rows[0];
      if (res) {
        return {
          day: res.day || 0,
          week: res.week || 0,
          month: res.month || 0,
          dayPrev: res.dayPrev || 0,
          weekPrev: res.weekPrev || 0,
          monthPrev: res.monthPrev || 0,
        };
      }
      return emptyPeriodCounts();
    } catch {
      // Fall back to countDocuments if aggregate is unsupported or fails
    }
  }

  const count = async (createdAt: Record<string, Date>) =>
    Number(await model.countDocuments({ ...baseFilter, createdAt }));

  const [day, week, month, dayPrev, weekPrev, monthPrev] = await Promise.all([
    count({ $gte: w.today }),
    count({ $gte: w.d7 }),
    count({ $gte: w.d30 }),
    count({ $gte: w.yesterday, $lt: w.today }),
    count({ $gte: w.d14, $lt: w.d7 }),
    count({ $gte: w.d60, $lt: w.d30 }),
  ]);

  return { day, week, month, dayPrev, weekPrev, monthPrev };
}

/**
 * Count TelemetryEvent rows, optionally filtered by event name(s).
 */
export async function periodTelemetryCounts(
  TelemetryEvent: Countable,
  event?: string | string[],
  extraFilter: Record<string, unknown> = {},
  tz?: string
): Promise<PeriodCounts> {
  const base: Record<string, unknown> = { ...extraFilter };
  if (typeof event === "string") base.event = event;
  else if (Array.isArray(event)) base.event = { $in: event };
  return periodDocumentCounts(TelemetryEvent, base, tz);
}

/**
 * Distinct identified userIds with any telemetry in each window.
 *
 * Buckets entirely inside MongoDB so only six counts come back, rather than
 * pulling every createdAt date for every user in the last 60 days into JS
 * memory.  The old approach transferred all of that data to the app server
 * and then iterated it — for a busy telemetry collection this could be
 * hundreds of megabytes and multiple seconds of JSON.parse.
 */
export async function periodDistinctUsers(
  distinctFn?: (filter: Record<string, unknown>) => Promise<unknown[]>,
  /**
   * Which identity to count, and what else must match.
   *
   * Defaults to userId so existing callers are unchanged. Launcher installs
   * count anonymousId instead: a launcher only gets a userId once someone
   * links a site account, and almost nobody does, so counting users measured
   * account links rather than installs.
   */
  opts: { field?: string; match?: Record<string, unknown> } = {}
): Promise<PeriodCounts> {
  const field = opts.field || "userId";
  const extraMatch = opts.match || {};
  // Same cold-start race as periodDocumentCounts — needs a live connection.
  await dbConnect();
  const w = getPeriodWindows(new Date(), await resolveTimeZone());

  try {
    const rows = (await TelemetryEvent.aggregate([
      {
        $match: {
          [field]: { $nin: [null, ""] },
          ...extraMatch,
          createdAt: { $gte: w.d60 },
        },
      },
      /*
       * First pass: per-user, record whether that user had ANY event in each
       * bucket.  $max of a boolean (0/1) is cheaper than $addToSet + $size
       * because it avoids building intermediate arrays.
       */
      {
        $group: {
          _id: "$" + field,
          inDay: { $max: { $cond: [{ $gte: ["$createdAt", w.today] }, 1, 0] } },
          inWeek: { $max: { $cond: [{ $gte: ["$createdAt", w.d7] }, 1, 0] } },
          inMonth: { $max: { $cond: [{ $gte: ["$createdAt", w.d30] }, 1, 0] } },
          inDayPrev: {
            $max: {
              $cond: [
                { $and: [{ $gte: ["$createdAt", w.yesterday] }, { $lt: ["$createdAt", w.today] }] },
                1,
                0,
              ],
            },
          },
          inWeekPrev: {
            $max: {
              $cond: [
                { $and: [{ $gte: ["$createdAt", w.d14] }, { $lt: ["$createdAt", w.d7] }] },
                1,
                0,
              ],
            },
          },
          inMonthPrev: {
            $max: {
              $cond: [
                { $and: [{ $gte: ["$createdAt", w.d60] }, { $lt: ["$createdAt", w.d30] }] },
                1,
                0,
              ],
            },
          },
        },
      },
      /* Second pass: sum the per-user flags into totals. */
      {
        $group: {
          _id: null,
          day: { $sum: "$inDay" },
          week: { $sum: "$inWeek" },
          month: { $sum: "$inMonth" },
          dayPrev: { $sum: "$inDayPrev" },
          weekPrev: { $sum: "$inWeekPrev" },
          monthPrev: { $sum: "$inMonthPrev" },
        },
      },
    ])) as Array<Record<string, number>>;

    const res = rows[0];
    if (res) {
      return {
        day: res.day || 0,
        week: res.week || 0,
        month: res.month || 0,
        dayPrev: res.dayPrev || 0,
        weekPrev: res.weekPrev || 0,
        monthPrev: res.monthPrev || 0,
      };
    }
    return emptyPeriodCounts();
  } catch {
    if (typeof distinctFn === "function") {
      const run = async (createdAt: Record<string, Date>) => {
        const ids = await distinctFn({
          createdAt,
          [field]: { $nin: [null, ""] },
          ...extraMatch,
        });
        return ids.length;
      };

      const [day, week, month, dayPrev, weekPrev, monthPrev] = await Promise.all([
        run({ $gte: w.today }),
        run({ $gte: w.d7 }),
        run({ $gte: w.d30 }),
        run({ $gte: w.yesterday, $lt: w.today }),
        run({ $gte: w.d14, $lt: w.d7 }),
        run({ $gte: w.d60, $lt: w.d30 }),
      ]);

      return { day, week, month, dayPrev, weekPrev, monthPrev };
    }
    return emptyPeriodCounts();
  }
}

