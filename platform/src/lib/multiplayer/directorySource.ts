import { loadSnapshot } from "@/lib/servers/snapshot";
import dbConnect from "@/lib/db";
import { instanceMemo } from "@/lib/instanceMemo";
import ServerListSnapshot from "@/lib/models/ServerListSnapshot";
import { isPublicPartyEdition } from "./catalogParty";
import { partyEditionsForGames } from "./partyEditions.server";
import { directoryPage, type DirectorySnapshot } from "./directory";
import { hasServerBrowser, listServerBrowserSlugs } from "@/lib/servers/browserGames";
import type { Game } from "@/lib/data/types";

export const offersEnabled = () => process.env.PLAYBOUND_ROOM_OFFERS === "1";
export function directoryGame(g: Game) {
  const blocked = (process.env.PLAYBOUND_ROOMS_DISABLED_PROVIDERS || "").split(",").map(s => s.trim());
  return hasServerBrowser(g.slug) && !blocked.includes(g.slug) &&
    g.playboundSupported !== false && (!g.status || g.status === "published");
}

// Only raw inputs are cached, never a viewer's result or interest list.
async function snapshots(games: Game[]): Promise<DirectorySnapshot[]> {
  if (!games.length) return [];
  // A game page should share its provider with the server browser. The
  // unfiltered directory still batches all providers into a single read.
  if (games.length === 1) {
    const snapshot = await loadSnapshot(games[0].slug);
    return snapshot ? [snapshot] : [];
  }
  return instanceMemo("room-directory:snapshots", 30_000, async () => {
    await dbConnect();
    return ServerListSnapshot.find({ slug: { $in: listServerBrowserSlugs() } })
      .select("slug servers okAt error").lean<DirectorySnapshot[]>();
  });
}

export async function readDirectory(games:Game[], cursor?:string, limit=24) {
  const [editions, rows] = await Promise.all([partyEditionsForGames(games), snapshots(games)]);
  return directoryPage(games.map(g => ({
    slug: g.slug, title: g.title,
    editions: (editions.get(g.slug) || []).filter(isPublicPartyEdition).map(e => e.slug),
  })), rows, Date.now(), cursor, limit);
}
