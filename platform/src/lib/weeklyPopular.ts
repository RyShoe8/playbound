import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import type { Game } from "./data/types";
import type { Edition } from "./editionTypes";
import { currentEditionSlug } from "./editionRedirects";
import { isBaseEditionSlug } from "./playTogether/editionMatch";
import { GAMEPLAY_ID, PLAY_END_MATCH, PLAY_START_MATCH } from "@/lib/admin/gameplayEvents";

type Ranking = { gameSlug: string; editionSlug: string | null };

// Only the ordering goes in the data cache. Resolve against the page's current
// published roster so a stale ranking cannot bring a removed title back.
export const weeklyRanks = unstable_cache(async () => {
  try {
    await dbConnect();
    const recent = { isBot: { $ne: true },
      createdAt: { $gte: new Date(Date.now() - 14 * 86400000) },
      "properties.gameSlug": { $type: "string", $ne: "" } };
    const [played, launched] = await Promise.all([
      TelemetryEvent.aggregate<{ _id: Ranking; totalMs: number }>([
        { $match: { ...PLAY_END_MATCH, ...recent, "properties.durationMs": { $type: "number", $gt: 0 } } },
        { $group: { _id: GAMEPLAY_ID, totalMs: { $sum: "$properties.durationMs" } } },
        { $sort: { totalMs: -1, "_id.gameSlug": 1, "_id.editionSlug": 1 } },
      ]),
      TelemetryEvent.aggregate<{ _id: Ranking; launches: number }>([
        { $match: { ...PLAY_START_MATCH, ...recent } },
        { $group: { _id: GAMEPLAY_ID, launches: { $sum: 1 } } },
        { $sort: { launches: -1, "_id.gameSlug": 1, "_id.editionSlug": 1 } },
      ]),
    ]);
    // Some sessions never report how long they lasted. Games known only by
    // their launches follow the ones with recorded playtime.
    const key = ({ gameSlug, editionSlug }: Ranking) => gameSlug + "/" + (editionSlug ?? "");
    const timed = new Set(played.map(row => key(row._id)));
    return [...played, ...launched.filter(row => !timed.has(key(row._id)))].map(row => row._id);
  } catch (error) {
    console.error("[weekly-popular] telemetry unavailable", error);
    return [];
  }
}, ["popular-ids-14-days-v5"], { revalidate: 900, tags: ["catalog", "live-activity"] });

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
    const edition = editionSlug ? editions.get(gameSlug)?.find(e => e.slug === currentEditionSlug(gameSlug, editionSlug)) : null;
    // A missing edition must never give its playtime to the base game. The base
    // game itself can be reported under a slug such as "official", with no row.
    if (!edition && !isBaseEditionSlug(editionSlug)) continue;
    entries.push({ game, edition: edition ?? null });
    if (entries.length === POPULAR_CANDIDATES) break;
  }
  return entries;
}
