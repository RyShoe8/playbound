import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { getPeriodWindows } from "@/lib/admin/analyticsPeriods";
import { normalizeTimeZone, zonedDaysAgo } from "@/lib/admin/zonedTime";
import { telemetryWindowCounts, type CountWindow } from "@/lib/telemetry/dailyCounts";

/** No viewer data is cached. Bot inclusion is part of the cache key. */
export async function computeAnalyticsSummary(includeBots: boolean, timeZone = "UTC") {
  await dbConnect();
  // Day boundaries and the daily chart follow the viewer's calendar, not the server's.
  const tz = normalizeTimeZone(timeZone);
  const now = new Date();
  const { today, yesterday, d7, d14, d30, d60 } = getPeriodWindows(now, tz);
  const botCondition = includeBots ? {} : { isBot: { $ne: true } };
  const distinctCount = async (field: string, createdAt: Record<string, Date>) => {
    // Count on Mongo instead of transferring potentially thousands of IDs.
    const rows = await TelemetryEvent.aggregate<{ count: number }>([
      { $match: { ...botCondition, createdAt, [field]: { $nin: [null, ""] } } },
      { $group: { _id: "$" + field } },
      { $count: "count" },
    ]);
    return rows[0]?.count ?? 0;
  };
  // Two at a time rather than seven: each of these scans the telemetry
  // collection, and seven together held seven pooled connections for up to
  // 80s while public pages waited behind them.
  const windows: CountWindow[] = [
    { key: "day", from: today, to: now },
    { key: "week", from: d7, to: now },
    { key: "month", from: d30, to: now },
    { key: "dayPrev", from: yesterday, to: today },
    { key: "weekPrev", from: d14, to: d7 },
    { key: "monthPrev", from: d60, to: d30 },
  ];
  const format = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  for (let day = 14; day >= 0; day--) {
    const from = zonedDaysAgo(day, now, tz);
    windows.push({ key: `date:${format.format(from)}`, from, to: day ? zonedDaysAgo(day - 1, now, tz) : now });
  }
  const counted = await telemetryWindowCounts(windows, includeBots, now);
  const total = (key: string) => [...(counted.get(key)?.values() ?? [])].reduce((a, b) => a + b, 0);
  const [uniqueSessions7d, identifiedUsers7d] = await Promise.all([
    distinctCount("sessionId", { $gte: d7 }),
    distinctCount("userId", { $gte: d7 }),
  ]);
  const [uniqueSessions7dPrev, identifiedUsers7dPrev] = await Promise.all([
    distinctCount("sessionId", { $gte: d14, $lt: d7 }),
    distinctCount("userId", { $gte: d14, $lt: d7 }),
  ]);
  const topEvents = [...(counted.get("week") ?? [])].map(([_id, count]) => ({ _id, count }))
    .sort((a, b) => b.count - a.count || a._id.localeCompare(b._id)).slice(0, 15);
  const dailyVolume = windows.filter(w => w.key.startsWith("date:"))
    .map(w => ({ _id: w.key.slice(5), count: total(w.key) })).filter(row => row.count > 0);
  return {
    eventsToday: total("day"), events7d: total("week"), events30d: total("month"),
    eventsTodayPrev: total("dayPrev"), events7dPrev: total("weekPrev"),
    events30dPrev: total("monthPrev"), uniqueSessions7d, identifiedUsers7d,
    uniqueSessions7dPrev, identifiedUsers7dPrev, topEvents, dailyVolume,
  };
}

export const loadAnalyticsSummary = unstable_cache(
  computeAnalyticsSummary, ["admin-analytics-summary-v3"], { revalidate: 900 }
);

