import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import User from "@/lib/models/User";
import { telemetryWindowCounts } from "@/lib/telemetry/dailyCounts";
import { zonedDateStart, zonedDaysAgo } from "./zonedTime";
import { campaignTable } from "@/lib/events/campaignStore";
import { PLAY_END_MATCH, PLAY_START_MATCH } from "./gameplayEvents";
import { actions, additive, ratio, mobileSurfaces, percent, type GameRow, type Metric, type Period, type Report } from "./analyticsReport";

const human = { isBot: { $ne: true } };
const identified = { $type: "string", $ne: "" };
const memberActivity = { ...human, userId: identified, event: { $in: Object.keys(actions) }, $nor: [{ event: "game_started", "properties.platform": "launcher" }] };
const limits = { maxTimeMS: 15_000 };
const lag = 13;
const zeroes = (n: number): number[] => Array(n).fill(0);

// The extra 13 days let the most recent week-two cohort finish. All offsets
// count local midnights, including 23-hour and 25-hour days.
export function calendar(days: Period, tz: string, endDate: string) {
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
  const counts = new Map([...new Set(Object.values(actions))].map(label => [label, [0, 0]]));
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
    const groups = [new Set<typeof actions[keyof typeof actions]>(), new Set<typeof actions[keyof typeof actions]>()];
    for (const item of actor.activity) {
      if (item.event === "edition_launched") playDates.add(item.day);
      if (item.day >= 0) activeDates.add(item.day);
      if (item.day >= 0) groups[Number(item.day >= days)].add(actions[item.event]);
    }
    groups.forEach((group, i) => { for (const action of group) counts.get(action)![i]++; });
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

  const launches = zeroes(length), hours = zeroes(length), sessions = zeroes(length), plays = zeroes(length);
  // Both trends and the ranking come from one pass over browser and launcher receipts.
  const [play] = await TelemetryEvent.aggregate<{
    daily: { _id: number; launches: number; hours: number; sessions: number; plays: number }[];
    games: GameRow[];
  }>([
    { $match: { ...human, createdAt: { $gte: start, $lt: end }, $or: [
      ...PLAY_START_MATCH.$or,
      { ...PLAY_END_MATCH, "properties.durationMs": { $type: "number", $gt: 0, $lte: Number.MAX_SAFE_INTEGER } },
    ] } },
    { $project: {
      day, slug: "$properties.gameSlug", title: "$properties.gameTitle",
      launches: { $cond: [{ $eq: ["$event", "edition_launched"] }, 1, 0] },
      starts: { $cond: [{ $in: ["$event", ["edition_launched", "game_started"]] }, 1, 0] },
      hours: { $cond: [{ $in: ["$event", ["game_ended", "game_finished"]] }, { $divide: ["$properties.durationMs", 3600000] }, 0] },
    } },
    { $facet: {
      daily: [{ $group: { _id: "$day", plays: { $sum: "$starts" }, sessions: { $sum: { $subtract: [1, "$starts"] } }, launches: { $sum: "$launches" }, hours: { $sum: "$hours" } } }],
      games: [
        { $match: { slug: { $type: "string", $ne: "" } } },
        { $group: { _id: "$slug", title: { $max: "$title" },
          launches: { $sum: { $cond: [{ $gte: ["$day", days] }, "$starts", 0] } },
          hours: { $sum: { $cond: [{ $gte: ["$day", days] }, "$hours", 0] } },
          previousLaunches: { $sum: { $cond: [{ $lt: ["$day", days] }, "$starts", 0] } },
          previousHours: { $sum: { $cond: [{ $lt: ["$day", days] }, "$hours", 0] } },
        } },
        { $match: { $or: [{ launches: { $gt: 0 } }, { hours: { $gt: 0 } }] } },
        { $sort: { hours: -1, launches: -1, _id: 1 } }, { $limit: 10 },
        { $project: { _id: 0, slug: "$_id", title: 1, launches: 1, hours: 1, previousHours: 1, previousLaunches: 1 } },
      ],
    } },
  ]).option(limits);
  for (const row of play.daily) {
    launches[row._id] = row.launches;
    hours[row._id] = row.hours;
    sessions[row._id] = row.sessions;
    plays[row._id] = row.plays;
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
  let accounts = await User.countDocuments({ createdAt: { $lt: start } }).maxTimeMS(15000);
  const totals = registrations.slice(lag).map(value => accounts += value);
  const time = additive("hours", "Play hours", "Total time across completed launcher and browser sessions, including guests. Counted on the day each session ended.", hours);
  time.unit = "hours";
  const overview: Metric[] = [
    { key: "active", label: "Active PlayBounders", daily: dailyActive, totals: members,
      description: "Distinct signed-in accounts that played a game in the launcher or browser, installed a game through the launcher, hosted or joined a party, accepted a friend, posted or replied. Counted once per period." },
    additive("accounts", "New accounts", "Accounts created across all signup methods.", registrations.slice(lag)),
    { key: "players", label: "Launcher players", daily: dailyPlayers, totals: players,
      description: "Signed-in accounts with a launcher game start. Multiple devices count once per period." },
    time,
    { key: "total", label: "Accounts", description: "Accounts created by the end of each day, based on accounts still on file. Deleted accounts are excluded from both periods.", daily: totals, totals: [totals[days - 1], totals[length - 1]] },
    additive("plays", "Game plays", "Recorded launcher and browser game starts, including guests. Duplicate launcher renderer events are excluded.", plays),
    ratio("session", "Avg. gameplay session", "Total completed play time divided by completed sessions. Sessions without a valid duration are excluded.", hours, sessions, true),
    additive("sessions", "Completed sessions", "Launcher and browser sessions ending with a valid play time.", sessions),
    { key: "playtime", label: "Play time per day", unit: "minutes", description: "Average time played across all players per calendar day, including days without play. Each point shows that day’s total.",
      daily: hours.map(h => h * 60), totals: [time.totals[0]! * 60 / days, time.totals[1]! * 60 / days] },
  ];
  const journey = [
    additive("first", "First-time players", "Accounts with their first recorded signed-in launcher game start.", first),
    additive("launches", "Game launches", "Game starts recorded by the launcher, including guests.", launches),
    cohort("activation", "7-day activation", "New accounts with their first launcher game start on signup day or the following six days. Grouped by signup date.", registrations, activated, 6),
    cohort("return", "Week 2 return", "First-time players who launched again on days 7–13 after first play. Grouped by first play date.", starters, retained, 13),
  ];
  return {
    dates, overview, journey, cohorts, games: play.games,
    breakdown: [...counts].map(([label, [previous, value]]) => ({ label, previous, value })).sort((a, b) => b.value - a.value),
    generatedAt: new Date().toISOString(),
  };
}

export const loadEngagement = unstable_cache(computeEngagement, ["admin-engagement-v4"], { revalidate: 900 });

export async function computeDiagnostics(days: Period, tz: string, endDate: string): Promise<Report> {
  await dbConnect();
  const { end, dates } = calendar(days, tz, endDate);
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

  const activity = await loadActivity(days, tz, endDate);
  const find = (key: string) => activity.find(m => m.key === key)!;
  return {
    dates, generatedAt: now.toISOString(),
    metrics: [
      find("failures"), find("outbound"),
      additive("guides", "Guide views", "Recorded guide views, including repeat visits.", guides),
      additive("views", "Page views", "Recorded page views, including repeat visits. Comparisons require complete coverage within the 180-day retention window.", pageViews),
      ...["launcher", "links", "signed", "failureRate", "posts"].map(find),
    ],
    breakdown: ["launcher", "links", "signed", "failureRate", "posts"].map(key => {
      const { label, totals, rate } = find(key);
      return rate ? { label, value: totals[1], rate: true } : { label: key === "launcher" ? "New launcher installations" : label, value: totals[1]! };
    }),
  };
}
export const loadDiagnostics = unstable_cache(computeDiagnostics, ["admin-diagnostics-v3"], { revalidate: 900 });

// Group installation retries before counting. Keep manual claims separate from
// library sync, which can also follow a completed edition installation.
export async function computeActivity(days: Period, tz: string, endDate: string): Promise<Metric[]> {
  await dbConnect();
  const { start, end, day } = calendar(days, tz, endDate);
  const rows = await TelemetryEvent.aggregate<{ _id: { day: number; event: string }; count: number; signed: number; mobile: number }>([
    { $match: { ...human, createdAt: { $gte: start, $lt: end }, $or: [
      { event: "launcher_install", anonymousId: identified },
      { event: "launcher_connected", userId: identified, "properties.firstConnect": true },
      { event: "launch_failed", "properties.source": "launcher" },
      { event: "game_installed", "properties.installMethod": "manual_claim" },
      { event: { $in: ["edition_installed", "edition_launched", "discussion_created", "discussion_reply", "party_created", "game_download_clicked", "official_download_clicked"] } },
    ] } },
    { $group: {
      _id: { event: "$event", key: { $switch: { branches: [
        { case: { $eq: ["$event", "launcher_install"] }, then: "$anonymousId" },
        { case: { $eq: ["$event", "launcher_connected"] }, then: "$userId" },
      ], default: day } } },
      day: { $min: day }, count: { $sum: 1 },
      signed: { $sum: { $cond: [{ $gt: ["$userId", ""] }, 1, 0] } },
      mobile: { $sum: { $cond: [{ $in: ["$properties.surface", mobileSurfaces] }, 1, 0] } },
    } },
    { $group: {
      _id: { event: "$_id.event", day: "$day" },
      count: { $sum: { $cond: [{ $in: ["$_id.event", ["launcher_install", "launcher_connected"]] }, 1, "$count"] } },
      signed: { $sum: "$signed" }, mobile: { $sum: "$mobile" },
    } },
  ]).option(limits);
  const series = (event: string, field: "count" | "signed" | "mobile" = "count") => {
    const result = zeroes(2 * days);
    for (const row of rows) if (row._id.event === event) result[row._id.day] = row[field];
    return result;
  };
  const add = (...data: number[][]) => data[0].map((_, i) => data.reduce((sum, values) => sum + values[i], 0));
  const launches = series("edition_launched"), failures = series("launch_failed");
  const clicks = add(series("game_download_clicked"), series("official_download_clicked"));
  const claims = series("game_installed");
  return [
    additive("launcher", "Launcher installs", "First contact from each launcher installation. Multiple devices can belong to one account.", series("launcher_install")),
    additive("links", "First account links", "Accounts connecting a launcher for the first time.", series("launcher_connected")),
    additive("installs", "Game installs", "Completed game and edition installs reported by the launcher. Library sync, updates and external clicks are excluded.", series("edition_installed")),
    additive("manual", "Manual installs · claims + clicks", "Manual library claims plus game file and official outbound clicks, including mobile links. A click and a later claim count separately. Off-site completion cannot be verified.", add(claims, clicks)),
    additive("clicks", "Outbound clicks", "Game file downloads and official site or store clicks, including mobile play links.", clicks),
    additive("claims", "Manual claims", "First manual install claim per game and platform. Excludes launcher and store sync.", claims),
    additive("outbound", "Mobile outbound clicks", "Mobile download and play link clicks. These cannot confirm a completed install.", series("official_download_clicked", "mobile")),
    additive("parties", "Parties", "New parties created, excluding joins to existing parties.", series("party_created")),
    additive("posts", "Posts and replies", "Discussion posts and replies, including multiple contributions from one member.", add(series("discussion_created"), series("discussion_reply"))),
    additive("failures", "Launch failures", "Launcher-reported failures. Browser attempts are excluded.", failures),
    ratio("signed", "Signed-in share of launches", "Signed-in launcher starts divided by all successful launcher starts.", series("edition_launched", "signed"), launches),
    ratio("failureRate", "Launch failure rate", "Launcher failures divided by successful starts plus failures. Browser attempts are excluded.", failures, add(launches, failures)),
  ];
}
export const loadActivity = unstable_cache(computeActivity, ["admin-activity-v1"], { revalidate: 900 });

export const loadCampaignStarts = unstable_cache(async (days: Period, tz: string, endDate: string) => {
  const { start, end, day } = calendar(days, tz, endDate);
  const table = await campaignTable();
  const rows = await table.aggregate<{ _id: number; count: number }>([
    { $match: {
      "runner.party": { $type: "string", $ne: "" }, "campaign.source": { $ne: "local-demo" },
      "campaign.chapters.0.startsAt": { $gte: start.toISOString(), $lt: end.toISOString() },
    } },
    { $group: { _id: { $dateDiff: { ...day.$dateDiff, endDate: { $toDate: { $arrayElemAt: ["$campaign.chapters.startsAt", 0] } } } }, count: { $sum: 1 } } },
  ], limits).toArray();
  const daily = zeroes(2 * days);
  for (const row of rows) daily[row._id] = row.count;
  return additive("campaigns", "Campaigns", "Party and solo runs by first scheduled mission, excluding local previews. Open Campaigns for completion and player counts.", daily);
}, ["admin-campaign-starts-v1"], { revalidate: 900 });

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
}, ["admin-active-members-v2"], { revalidate: 900 });
