import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import User from "@/lib/models/User";
import { telemetryWindowCounts } from "@/lib/telemetry/dailyCounts";
import { zonedDateStart, zonedDaysAgo } from "./zonedTime";
import { actions, additive, mobileSurfaces, percent, type GameRow, type Metric, type Period, type Report } from "./analyticsReport";

const human = { isBot: { $ne: true } };
const identified = { $type: "string", $ne: "" };
const memberActivity = { ...human, userId: identified, event: { $in: Object.keys(actions) } };
const limits = { maxTimeMS: 15_000 };
const lag = 13;
const zeroes = (n: number): number[] => Array(n).fill(0);

// The extra 13 days let the most recent week-two cohort finish. All offsets
// count local midnights, including 23-hour and 25-hour days.
function calendar(days: Period, tz: string, endDate: string) {
  const end = zonedDateStart(endDate, tz)!;
  const start = zonedDaysAgo(2 * days, end, tz);
  const from = zonedDaysAgo(lag, start, tz);
  const dates = Array.from({ length: 2 * days + lag }, (_, i) => {
    const date = new Date(endDate);
    date.setUTCDate(date.getUTCDate() - (2 * days + lag - i));
    return date.toISOString().slice(0, 10);
  });
  const day = { $dateDiff: { startDate: start, endDate: "$createdAt", unit: "day", timezone: tz } };
  return { end, start, from, dates, day };
}

type Actor = {
  activity: { day: number; event: keyof typeof actions }[];
  firstDay: number | null;
  signupDay: number | null;
};

export async function computeEngagement(days: Period, tz: string, endDate: string) {
  await dbConnect();
  const { end, start, from, day, dates } = calendar(days, tz, endDate);
  const length = 2 * days;
  const dailyActive = zeroes(length), dailyPlayers = zeroes(length), first = zeroes(length);
  const members: [number, number] = [0, 0], players: [number, number] = [0, 0];
  const counts = new Map([...new Set(Object.values(actions))].map(label => [label, 0]));
  const registrations = zeroes(length + lag), activated = zeroes(length + lag);
  const starters = zeroes(length + lag), retained = zeroes(length + lag);

  const signups = await User.aggregate<{ _id: number; count: number }>([
    { $match: { createdAt: { $gte: from, $lt: end } } },
    { $group: { _id: day, count: { $sum: 1 } } },
  ]).option(limits);
  for (const row of signups) registrations[row._id + lag] = row.count;

  // Collapse repeats before looking for pre-window play. Only indexed account
  // probes, never a lifetime distinct scan. No identity leaves the pipeline.
  const actors = TelemetryEvent.aggregate<Actor>([
    { $match: { ...memberActivity, createdAt: { $gte: from, $lt: end } } },
    { $group: {
      _id: "$userId", activity: { $addToSet: { day, event: "$event" } },
      first: { $min: { $cond: [{ $eq: ["$event", "edition_launched"] }, "$createdAt", null] } },
    } },
    { $set: { player: { $cond: ["$first", "$_id", false] } } },
    { $lookup: {
      from: TelemetryEvent.collection.name, localField: "player", foreignField: "userId", as: "earlier",
      pipeline: [{ $match: { ...human, event: "edition_launched", createdAt: { $lt: from } } }, { $limit: 1 }, { $project: { _id: 1 } }],
    } },
    { $set: { newPlayer: { $and: [{ $ne: ["$first", null] }, { $eq: [{ $size: "$earlier" }, 0] }] } } },
    { $set: { account: { $cond: ["$newPlayer", { $convert: { input: "$_id", to: "objectId", onError: null } }, null] } } },
    { $lookup: {
      from: User.collection.name, localField: "account", foreignField: "_id", as: "registration",
      pipeline: [{ $project: { _id: 0, createdAt: 1, day } }],
    } },
    { $project: {
      _id: 0, activity: 1,
      firstDay: { $cond: ["$newPlayer", { $dateDiff: { ...day.$dateDiff, endDate: "$first" } }, null] },
      signupDay: { $cond: [{ $lte: [{ $first: "$registration.createdAt" }, "$first"] }, { $first: "$registration.day" }, null] },
    } },
  ]).option(limits).cursor<Actor>({ batchSize: 500 });

  for await (const actor of actors) {
    const activeDates = new Set<number>(), playDates = new Set<number>();
    const current = new Set<typeof actions[keyof typeof actions]>();
    for (const item of actor.activity) {
      if (item.event === "edition_launched") playDates.add(item.day);
      if (item.day >= 0) activeDates.add(item.day);
      if (item.day >= days) current.add(actions[item.event]);
    }
    for (const action of current) counts.set(action, counts.get(action)! + 1);
    for (const [set, series, totals] of [[activeDates, dailyActive, members], [playDates, dailyPlayers, players]] as const) {
      let previous = false, recent = false;
      for (const d of set) {
        if (d < 0) continue;
        series[d]++;
        if (d < days) previous = true;
        else recent = true;
      }
      if (previous) totals[0]++;
      if (recent) totals[1]++;
    }
    const { firstDay, signupDay } = actor;
    if (firstDay == null) continue;
    if (firstDay >= 0) first[firstDay]++;
    starters[firstDay + lag]++;
    if (signupDay != null && signupDay >= -lag && firstDay - signupDay <= 6) activated[signupDay + lag]++;
    if ([...playDates].some(d => d >= firstDay + 7 && d <= firstDay + 13)) retained[firstDay + lag]++;
  }

  const launches = zeroes(length), hours = zeroes(length);
  // Both trends and the ranking come from one pass over launcher receipts.
  const [play] = await TelemetryEvent.aggregate<{
    daily: { _id: number; launches: number; hours: number }[];
    games: GameRow[];
  }>([
    { $match: { ...human, createdAt: { $gte: start, $lt: end }, $or: [
      { event: "edition_launched" },
      { event: "game_ended", "properties.incomplete": { $ne: true }, "properties.durationMs": { $type: "number", $gt: 0, $lte: Number.MAX_SAFE_INTEGER } },
    ] } },
    { $project: {
      day, slug: "$properties.gameSlug", title: "$properties.gameTitle",
      launches: { $cond: [{ $eq: ["$event", "edition_launched"] }, 1, 0] },
      hours: { $cond: [{ $eq: ["$event", "game_ended"] }, { $divide: ["$properties.durationMs", 3600000] }, 0] },
    } },
    { $facet: {
      daily: [{ $group: { _id: "$day", launches: { $sum: "$launches" }, hours: { $sum: "$hours" } } }],
      games: [
        { $match: { day: { $gte: days }, slug: { $type: "string", $ne: "" } } },
        { $group: { _id: "$slug", title: { $max: "$title" }, launches: { $sum: "$launches" }, hours: { $sum: "$hours" } } },
        { $sort: { hours: -1, launches: -1, _id: 1 } }, { $limit: 10 },
        { $project: { _id: 0, slug: "$_id", title: 1, launches: 1, hours: 1 } },
      ],
    } },
  ]).option(limits);
  for (const row of play.daily) {
    launches[row._id] = row.launches;
    hours[row._id] = row.hours;
  }

  const cohorts: NonNullable<Report["cohorts"]> = [];
  function cohort(key: string, label: string, description: string, eligible: number[], converted: number[], shift: number): Metric {
    const offset = lag - shift;
    const sum = (values: number[], i: number) => values.slice(offset + i, offset + i + days).reduce((a, b) => a + b, 0);
    cohorts.push({ label, lag: shift, eligible: sum(eligible, days), converted: sum(converted, days) });
    return {
      key, label, description, lag: shift, rate: true,
      daily: Array.from({ length }, (_, i) => percent(converted[offset + i], eligible[offset + i])),
      totals: [percent(sum(converted, 0), sum(eligible, 0)), percent(sum(converted, days), sum(eligible, days))],
    };
  }
  const overview: Metric[] = [
    { key: "active", label: "Active members", daily: dailyActive, totals: members,
      description: "Distinct signed-in accounts with a launcher start or install, party creation or join, friend acceptance, post or reply. Counted once per period." },
    additive("accounts", "New accounts", "Accounts created across all signup methods.", registrations.slice(lag)),
    { key: "players", label: "Launcher players", daily: dailyPlayers, totals: players,
      description: "Signed-in accounts with a launcher game start. Multiple devices count once per period." },
    additive("hours", "Play hours", "Completed launcher sessions including guests, counted on the day they ended. Incomplete sessions are excluded.", hours),
  ];
  const journey = [
    additive("first", "First-time players", "Accounts with their first recorded signed-in launcher game start.", first),
    additive("launches", "Game launches", "Game starts recorded by the launcher, including guests.", launches),
    cohort("activation", "7-day activation", "New accounts with their first launcher game start on signup day or the following six days. Grouped by signup date.", registrations, activated, 6),
    cohort("return", "Week 2 return", "First-time players who launched again on days 7–13 after first play. Grouped by first play date.", starters, retained, 13),
  ];
  return {
    dates, overview, journey, cohorts, games: play.games,
    breakdown: [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
    generatedAt: new Date().toISOString(),
  };
}

export const loadEngagement = unstable_cache(computeEngagement, ["admin-engagement-v1"], { revalidate: 900 });

export async function computeDiagnostics(days: Period, tz: string, endDate: string): Promise<Report> {
  await dbConnect();
  const { start, end, dates, day } = calendar(days, tz, endDate);
  const pageViews: (number | null)[] = [], guides: number[] = [];
  const boundaries = [...dates.slice(lag).map(date => zonedDateStart(date, tz)!), end];
  const now = new Date();
  // Preserve the daily summary reader's 94-day bound for the 90 + 90 view.
  for (let i = 0; i < days * 2; i += 90) {
    const windows = boundaries.slice(i, Math.min(i + 90, 2 * days)).map((from, j) => ({
      key: String(i + j), from, to: boundaries[i + j + 1],
    }));
    const volumes = await telemetryWindowCounts(windows, false, now, ["page_view", "guide_viewed"]);
    for (const w of windows) {
      const row = volumes.get(w.key)!;
      // Raw page views expire after 180 days. Never compare a partial day.
      pageViews.push(w.from.getTime() < now.getTime() - 180 * 86400000 ? null : row.get("page_view") ?? 0);
      guides.push(row.get("guide_viewed") ?? 0);
    }
  }

  const failed = zeroes(days * 2), clicks = zeroes(days * 2);
  const rows = await TelemetryEvent.aggregate<{ _id: { day: number; event: string }; count: number }>([
    { $match: { ...human, createdAt: { $gte: start, $lt: end }, $or: [
      { event: "launch_failed", "properties.source": "launcher" },
      { event: "official_download_clicked", "properties.surface": { $in: mobileSurfaces } },
    ] } },
    { $group: { _id: { event: "$event", day }, count: { $sum: 1 } } },
  ]).option(limits);
  for (const row of rows) (row._id.event === "launch_failed" ? failed : clicks)[row._id.day] = row.count;

  const summary = await TelemetryEvent.aggregate<{ _id: string; count: number; signed: number }>([
    { $match: { ...human, createdAt: { $gte: boundaries[days], $lt: end }, $or: [
      { event: "launcher_install", anonymousId: identified },
      { event: "launcher_connected", userId: identified, "properties.firstConnect": true },
      { event: { $in: ["edition_launched", "discussion_created", "discussion_reply"] } },
    ] } },
    { $group: {
      _id: { event: "$event", key: { $switch: { branches: [
        { case: { $eq: ["$event", "launcher_install"] }, then: "$anonymousId" },
        { case: { $eq: ["$event", "launcher_connected"] }, then: "$userId" },
      ], default: null } } },
      // Only installation and connection events need one bucket per identity.
      // Launches and posts stay in a single counter per event.
      count: { $sum: 1 },
      signed: { $sum: { $cond: [{ $gt: ["$userId", ""] }, 1, 0] } },
    } },
    { $group: {
      _id: "$_id.event",
      count: { $sum: { $cond: [{ $eq: ["$_id.key", null] }, "$count", 1] } },
      signed: { $sum: "$signed" },
    } },
  ]).option(limits);
  const count = (name: string) => summary.find(r => r._id === name)?.count ?? 0;
  const launches = count("edition_launched");
  const failures = failed.slice(days).reduce((sum, v) => sum + v, 0);
  const signed = summary.find(r => r._id === "edition_launched")?.signed ?? 0;
  return {
    dates, generatedAt: now.toISOString(),
    metrics: [
      additive("failures", "Launch failures", "Launcher-reported failures. Browser attempts are excluded.", failed),
      additive("outbound", "Outbound clicks", "Mobile download and play link clicks. These cannot confirm a completed install.", clicks),
      additive("guides", "Guide views", "Recorded guide views, including repeat visits.", guides),
      additive("views", "Page views", "Recorded page views, including repeat visits. Comparisons require complete coverage within the 180-day retention window.", pageViews),
    ],
    breakdown: [
      { label: "New launcher installations", value: count("launcher_install") },
      { label: "First account links", value: count("launcher_connected") },
      { label: "Signed-in share of launches", value: percent(signed, launches), rate: true },
      { label: "Launch failure rate", value: percent(failures, launches + failures), rate: true },
      { label: "Posts and replies", value: count("discussion_created") + count("discussion_reply") },
    ],
  };
}
export const loadDiagnostics = unstable_cache(computeDiagnostics, ["admin-diagnostics-v2"], { revalidate: 900 });

// The admin home needs two counts, without cohort lookups, charts or game rankings.
export const loadActiveMembers = unstable_cache(async (tz: string, endDate: string) => {
  await dbConnect();
  const { start, end } = calendar(28, tz, endDate);
  const split = zonedDaysAgo(28, end, tz);
  const rows = await TelemetryEvent.aggregate<{ _id: boolean; total: number }>([
    { $match: { ...memberActivity, createdAt: { $gte: start, $lt: end } } },
    { $group: { _id: { account: "$userId", current: { $gte: ["$createdAt", split] } } } },
    { $group: { _id: "$_id.current", total: { $sum: 1 } } },
  ]).option(limits);
  return {
    current: rows.find(r => r._id)?.total ?? 0,
    previous: rows.find(r => !r._id)?.total ?? 0,
  };
}, ["admin-active-members-v1"], { revalidate: 900 });
