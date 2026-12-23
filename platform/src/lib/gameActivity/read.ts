import { unstable_cache } from "next/cache";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { PLAY_END_MATCH, PLAY_START_MATCH, PLAYER_ID } from "@/lib/admin/gameplayEvents";
import { awards, community, DAY, personal, popularHour, type Play } from "./stats";

export const validEnd = { ...PLAY_END_MATCH, "properties.durationMs": { $gt: 0, $lte: DAY } };
export const fields = {
  _id: 0,
  at: { $toLong: "$createdAt" },
  duration: "$properties.durationMs",
  elapsed: "$properties.elapsedMs",
  breaks: "$properties.breaks",
  id: "$properties.gameplaySessionId",
  offset: "$properties.utcOffsetMinutes",
  edition: "$properties.editionSlug",
  name: "$properties.editionName",
  party: "$properties.partyId",
  player: PLAYER_ID,
};
// The browser hook currently measures an outbound tab handoff. It cannot
// confirm gameplay in the destination, so exclude it from awards and records.
export const playerScope = {
  isBot: { $ne: true },
  "properties.platform": { $ne: "browser" },
  "properties.clientTimestampRejected": { $exists: false },
};
const scope = (slug: string) => ({ ...playerScope, "properties.gameSlug": slug });

// Cache just the aggregate, never a player's history. Read only completed
// sessions for this game in the indexed window, independent of Playing Now.
const recent = unstable_cache(
  async (slug: string) => {
    const since = Date.now() - 30 * DAY;
    const ends = await TelemetryEvent.aggregate<Play>([
      { $match: { ...scope(slug), ...validEnd, createdAt: { $gte: new Date(since) } } },
      {
        $project: {
          _id: 0,
          at: fields.at,
          duration: fields.duration,
          elapsed: fields.elapsed,
          breaks: fields.breaks,
          player: PLAYER_ID,
        },
      },
    ]);
    return community(ends, since);
  },
  ["game-activity-30-v1"],
  { revalidate: 900 },
);

const distribution = unstable_cache(
  async (slug: string) => {
    const rows = await TelemetryEvent.aggregate<{ total: number }>([
      { $match: { ...scope(slug), ...validEnd, userId: { $type: "string" } } },
      { $group: { _id: "$userId", total: { $sum: fields.duration } } },
      { $project: { _id: 0, total: 1 } },
    ]);
    return rows.map((r) => r.total);
  },
  ["game-activity-totals-v1"],
  { revalidate: 3600 },
);

export async function playtimeRank(slug: string, total: number, totals?: number[]) {
  const population = totals ?? await distribution(slug);
  return total && population.length >= 10
    ? Math.min(100, Math.ceil(100 * (1 + population.filter(n => n > total).length) / population.length))
    : null;
}

async function player(slug: string, userId: string, offset: number) {
  const filter = { ...scope(slug), userId };
  const [starts, ends, backup, totals] = await Promise.all([
    TelemetryEvent.aggregate<Play>([{ $match: { ...filter, ...PLAY_START_MATCH } }, { $project: fields }]),
    TelemetryEvent.aggregate<Play>([{ $match: { ...filter, ...validEnd } }, { $project: fields }]),
    TelemetryEvent.exists({
      ...filter,
      event: "save_operation",
      $or: [
        { "properties.operation": "snapshot", "properties.outcome": "captured" },
        { "properties.operation": "upload", "properties.outcome": "uploaded" },
      ],
    }),
    distribution(slug),
  ]);
  const ids = [...new Set(starts.map((s) => s.party).filter((p) => typeof p === "string" && p.length))];
  const parties = ids.length
    ? await TelemetryEvent.distinct("properties.partyId", {
        ...scope(slug),
        event: "edition_launched",
        userId: { $type: "string", $ne: userId },
        "properties.partyId": { $in: ids },
      })
    : [];
  const stats = personal(starts, ends, Math.floor((Date.now() + offset * 60000) / DAY), offset);
  const percentile = await playtimeRank(slug, stats.total, totals);
  return { ...stats, percentile, parties: parties.length, saved: !!backup };
}

export async function readActivity(slug: string, userId: string | null, zone: string, offset: number) {
  const [{ average, peak, starts }, me] = await Promise.all([
    recent(slug),
    userId ? player(slug, userId, offset) : null,
  ]);
  return {
    average,
    peak,
    hour: popularHour(starts, zone),
    me,
    badges: awards(me, me?.parties ?? 0, !!me?.saved),
  };
}
export type GameActivity = Awaited<ReturnType<typeof readActivity>>;
