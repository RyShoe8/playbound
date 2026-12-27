import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { GAMEPLAY_ID, PLAY_START_MATCH } from "./admin/gameplayEvents";
import { editionsFromRow, type LibraryEditionRow } from "./library/installedEditions";
import { isBaseEditionSlug } from "./playTogether/editionMatch";

type Recent = { gameSlug: string; editionSlug: string | null };
type Installed = LibraryEditionRow & { gameSlug: string };

export function recentlyInstalled(plays: Recent[], installs: Installed[]) {
  const installed = new Map(installs.map(row => [row.gameSlug, editionsFromRow(row)]));
  const seen = new Set<string>();
  return plays.flatMap(({gameSlug, editionSlug}) => {
    const copies = installed.get(gameSlug);
    if (!copies?.size || seen.has(gameSlug)) return [];
    if (!isBaseEditionSlug(editionSlug) && !copies.has(editionSlug!)) return [];
    seen.add(gameSlug);
    return [{gameSlug, editionSlug: isBaseEditionSlug(editionSlug) ? null : editionSlug}];
  });
}

// Private to the signed-in homepage. Never put account history in the
// public launcher feed. Ignore views, install clicks and retired copies.
export async function recentHomeGames(userId: string) {
  await dbConnect();
  const rows = await TelemetryEvent.aggregate<{_id: Recent}>([
    { $match: { ...PLAY_START_MATCH, userId, isBot: { $ne: true },
      "properties.gameSlug": { $type: "string", $ne: "" } } },
    { $sort: { createdAt: -1 } }, { $limit: 200 },
    { $group: { _id: GAMEPLAY_ID, played: { $max: "$createdAt" } } },
    { $sort: { played: -1 } }, { $limit: 45 },
  ]);
  if (!rows.length) return [];
  const plays = rows.map(r => r._id);
  const installs = await LibraryEntry.find({ userId, installed: true, platform: "desktop",
    gameSlug: { $in: plays.map(p => p.gameSlug) } }, "gameSlug installed installedEditions editionSlug").lean<Installed[]>();
  return recentlyInstalled(plays, installs);
}
