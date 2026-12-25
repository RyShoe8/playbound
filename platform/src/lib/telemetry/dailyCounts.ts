import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import TelemetryDaySummary from "@/lib/models/TelemetryDaySummary";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const VERSION = 1;
type HourCount = { hour: number; event: string; isBot: boolean; count: number };
type DaySummary = { _id: Date; version: number; rows: HourCount[] };
export type CountWindow = { key: string; from: Date; to: Date };
type Range = { from: number; to: number };
const dayStart = (ms: number) => Math.floor(ms / DAY) * DAY;

function mergedRanges(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const range of ranges.sort((a, b) => a.from - b.from)) {
    const prev = out.at(-1);
    if (prev && range.from <= prev.to) prev.to = Math.max(prev.to, range.to);
    else out.push({ ...range });
  }
  return out;
}

/** Hourly maintenance. Only summarize days beyond the 48h accepted late-event window. */
export async function refreshTelemetryDaySummaries(now = new Date()) {
  await dbConnect();
  const first = dayStart(now.getTime() - 93 * DAY);
  const closedBefore = dayStart(now.getTime() - 72 * HOUR);
  const existing = await TelemetryDaySummary.find({
    _id: { $gte: new Date(first), $lt: new Date(closedBefore) }, version: VERSION,
  }).select("_id").lean<Array<{ _id: Date }>>();
  const present = new Set(existing.map(row => row._id.getTime()));
  const missing: number[] = [];
  for (let day = first; day < closedBefore; day += DAY) if (!present.has(day)) missing.push(day);
  if (!missing.length) return { daysBuilt: 0 };

  // One bounded pass for bootstrap; normally just one newly settled day.
  const ranges = mergedRanges(missing.map(from => ({ from, to: from + DAY })));
  const counts = await TelemetryEvent.aggregate<{
    _id: { hour: Date; event: string; isBot: boolean }; count: number;
  }>([
    { $match: { $or: ranges.map(r => ({ createdAt: { $gte: new Date(r.from), $lt: new Date(r.to) } })) } },
    { $group: {
      _id: {
        hour: { $dateTrunc: { date: "$createdAt", unit: "hour", timezone: "UTC" } },
        event: "$event",
        isBot: { $eq: [{ $ifNull: ["$isBot", false] }, true] },
      }, count: { $sum: 1 },
    } },
  ]).option({ maxTimeMS: 30_000 });
  const byDay = new Map(missing.map(day => [day, [] as HourCount[]]));
  for (const row of counts) {
    const hour = row._id.hour.getTime();
    byDay.get(dayStart(hour))?.push({
      hour: new Date(hour).getUTCHours(), event: row._id.event, isBot: row._id.isBot, count: row.count,
    });
  }
  // Empty days are saved too, so they don't trigger repeated scans. Each day
  // replaces atomically; an interrupted bootstrap leaves safe raw-read fallbacks.
  await TelemetryDaySummary.bulkWrite([...byDay].map(([day, rows]) => ({
    replaceOne: {
      filter: { _id: new Date(day) },
      replacement: { _id: new Date(day), version: VERSION, builtAt: now, expiresAt: new Date(day + 100 * DAY), rows },
      upsert: true,
    },
  })), { ordered: true });
  return { daysBuilt: missing.length };
}

/**
 * Count overlapping windows in one read of summaries plus one bounded raw scan.
 * Recent/missing days remain live. Fractional-offset timezone and rolling-window
 * boundaries read their partial hours raw, preserving exact [from,to) semantics.
 */
export async function telemetryWindowCounts(windows: CountWindow[], includeBots: boolean, now = new Date(), events?: string[]) {
  await dbConnect();
  const result = new Map(windows.map(w => [w.key, new Map<string, number>()]));
  const valid = windows.filter(w => w.from < w.to);
  if (!valid.length) return result;
  const first = Math.min(...valid.map(w => w.from.getTime()));
  const last = Math.max(...valid.map(w => w.to.getTime()));
  if (!Number.isFinite(first) || !Number.isFinite(last) || last - first > 94 * DAY) {
    throw new Error("Telemetry summary windows must be valid and span at most 94 days");
  }
  const edges = [...new Set(valid.flatMap(w => [w.from.getTime(), w.to.getTime()]))].sort((a, b) => a - b);
  const closedBefore = dayStart(now.getTime() - 72 * HOUR);
  const docs = await TelemetryDaySummary.find({
    _id: { $gte: new Date(dayStart(first)), $lt: new Date(Math.min(last, closedBefore)) }, version: VERSION,
  }).lean<DaySummary[]>();
  const byDay = new Map(docs.map(doc => [doc._id.getTime(), doc]));
  const raw: Range[] = [];
  const selected = events && new Set(events);
  const add = (instant: number, event: string, count: number) => {
    if (selected && !selected.has(event)) return;
    for (const w of valid) {
      if (instant >= w.from.getTime() && instant < w.to.getTime()) {
        const events = result.get(w.key)!;
        events.set(event, (events.get(event) ?? 0) + count);
      }
    }
  };
  for (let day = dayStart(first); day < last; day += DAY) {
    const doc = byDay.get(day);
    if (!doc) {
      raw.push({ from: Math.max(day, first), to: Math.min(day + DAY, last) });
      continue;
    }
    const usable = new Set<number>();
    for (let hour = 0; hour < 24; hour++) {
      const from = day + hour * HOUR;
      const to = from + HOUR;
      if (to <= first || from >= last) continue;
      if (from < first || to > last || edges.some(edge => edge > from && edge < to)) {
        raw.push({ from: Math.max(from, first), to: Math.min(to, last) });
      } else usable.add(hour);
    }
    for (const row of doc.rows) {
      if (usable.has(row.hour) && (includeBots || !row.isBot)) add(day + row.hour * HOUR, row.event, row.count);
    }
  }
  const ranges = mergedRanges(raw);
  if (ranges.length) {
    const rows = await TelemetryEvent.aggregate<{ _id: { bucket: number; event: string }; count: number }>([
      { $match: {
        ...(events ? { event: { $in: events } } : {}),
        ...(includeBots ? {} : { isBot: { $ne: true } }),
        $or: ranges.map(r => ({ createdAt: { $gte: new Date(r.from), $lt: new Date(r.to) } })),
      } },
      { $group: {
        _id: {
          event: "$event",
          bucket: { $switch: {
            branches: edges.slice(1).map((edge, i) => ({ case: { $lt: ["$createdAt", new Date(edge)] }, then: edges[i] })),
            default: last,
          } },
        }, count: { $sum: 1 },
      } },
    ]).option({ maxTimeMS: 15_000 });
    for (const row of rows) add(row._id.bucket, row._id.event, row.count);
  }
  return result;
}
