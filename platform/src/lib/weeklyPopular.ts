import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import type { Game } from "./data/types";
import type { Edition } from "./editionTypes";
import { GAMEPLAY_ID, PLAY_END_MATCH } from "@/lib/admin/gameplayEvents";

type Ranking = { gameSlug: string; editionSlug: string | null };

async function playtimeRanks(days?: number): Promise<Ranking[]> {
  const rows = await TelemetryEvent.aggregate<{
    _id: Ranking; totalMs: number;
  }>([
    { $match: { ...PLAY_END_MATCH, isBot: { $ne: true },
      ...(days ? { createdAt: { $gte: new Date(Date.now() - days * 86400000) } } : {}),
      "properties.durationMs": { $type: "number", $gt: 0 },
      "properties.gameSlug": { $type: "string", $ne: "" } } },
    { $group: { _id: GAMEPLAY_ID, totalMs: { $sum: "$properties.durationMs" } } },
    { $sort: { totalMs: -1, "_id.gameSlug": 1, "_id.editionSlug": 1 } },
  ]);
  return rows.map(row => row._id);
}

// Only the ordering goes in the data cache. Resolve against the page's current
// published roster so a stale ranking cannot bring a removed title back.
// Games played in the last 14 days come first. All-time playtime fills the rest,
// because a quiet fortnight left only a few games once the filters applied.
export const weeklyRanks = unstable_cache(async () => {
  try {
    await dbConnect();
    const [recent, allTime] = await Promise.all([playtimeRanks(14), playtimeRanks()]);
    const key = (rank: Ranking) => rank.gameSlug + "/" + (rank.editionSlug ?? "");
    const seen = new Set(recent.map(key));
    return [...recent, ...allTime.filter(rank => !seen.has(key(rank)))];
  } catch (error) {
    console.error("[weekly-popular] telemetry unavailable", error);
    return [];
  }
}, ["popular-ids-14-days-then-all-time-v1"], { revalidate: 900, tags: ["catalog", "live-activity"] });

// More than Home shows, so the shelf stays full after each player's access and
// device filters remove some.
export const POPULAR_CANDIDATES = 60;

export function resolvePopular(
  ranks: readonly Ranking[],
  published: ReadonlyMap<string, Game>,
  editions: ReadonlyMap<string, Edition[]>,
) {
  const entries: { game: Game; edition: Edition | null }[] = [];
  for (const { gameSlug, editionSlug } of ranks) {
    const game = published.get(gameSlug);
    if (!game) continue;
    const edition = editionSlug ? editions.get(gameSlug)?.find(e => e.slug === editionSlug) : null;
    // A missing edition must never give its playtime to the base game.
    if (editionSlug && !edition) continue;
    entries.push({ game, edition: edition ?? null });
    if (entries.length === POPULAR_CANDIDATES) break;
  }
  return entries;
}
