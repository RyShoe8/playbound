import { createHash } from "node:crypto";
import type { GameServer } from "@/lib/servers/types";
import { directoryEditions } from "@/lib/servers/directoryEditions";
import { hasServerBrowser } from "@/lib/servers/browserGames";
import { uniqueServers } from "../../../public/library-owned/serverTools.mjs";

export type DirectoryGame = { slug: string; title: string; editions: string[] };
export type DirectorySnapshot = {
  slug: string; okAt: Date | null; error?: string | null; servers: GameServer[];
};
export type RoomCard = {
  id: string; game: string; gameTitle: string; edition: string | null;
  title: string; map: string | null; kind: "match" | "server";
  occupied: number | null; bots: number | null; capacity: number | null;
  observedAt: string; expiresAt: string; sourceLabel?: string;
};

export type DirectoryPage = {
  items: RoomCard[]; cursor?: string; revision: string; total: number;
  sources: { fresh: number; stale: number; unavailable: number };
};

const lifetime = 10 * 60_000; // Two scheduled refresh intervals.
const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("base64url").slice(0,24);
const count = (n: number | null) => n !== null && Number.isSafeInteger(n) && n >= 0 ? n : null;

// A directory observation is never a seat, a join ticket or a native room.
// No destination, credentials, free-form provider fields or user IDs leave here.
export function directoryPage(games: DirectoryGame[], snapshots: DirectorySnapshot[],
  now: number, cursor?: string, limit = 24): DirectoryPage | null {
  const sources = { fresh: 0, stale: 0, unavailable: 0 };
  const bySlug = new Map(snapshots.map(s => [s.slug, s]));
  const cards: RoomCard[] = [];
  for (const game of games) {
    if (!hasServerBrowser(game.slug)) continue;
    const snapshot = bySlug.get(game.slug);
    const observed = snapshot?.okAt?.getTime();
    if (!snapshot || !observed || observed > now || !Array.isArray(snapshot.servers)) {
      sources.unavailable++;
      continue;
    }
    if (snapshot.error || observed + lifetime <= now) {
      sources.stale++;
      continue;
    }
    sources.fresh++;
    const editions = new Set(game.editions);
    const observedAt = new Date(observed).toISOString();
    const expiresAt = new Date(observed + lifetime).toISOString();
    const rows: GameServer[] = uniqueServers(directoryEditions(game.slug, snapshot.servers).filter(row =>
      row && typeof row.id === "string" && typeof row.name === "string" && (!row.gameSlug || row.gameSlug === game.slug) &&
      (!row.editionSlug || editions.has(row.editionSlug))));
    for (const row of rows) {
      if (!row.id || !row.name?.trim() || row.protected || row.acceptingPlayers === false ||
        row.gameType === "steam-concurrent" || row.id.startsWith("steam-concurrent:") || /:lobby$/i.test(row.id) ||
        row.sourceType === "playbound_hosted") continue;
      const match = /^(?:wesnoth|hw):/.test(row.id);
      if (!match && (!row.host || !(row.port > 0 && row.port <= 65535))) continue;
      const capacity = count(row.maxPlayers) || null;
      const occupied = count(row.players);
      if (capacity && occupied !== null && occupied >= capacity) continue;
      cards.push({
        id: digest([game.slug, row.editionSlug, row.id, row.host, row.port]),
        game: game.slug, gameTitle: game.title, edition: row.editionSlug || null,
        title: row.name.trim().slice(0,150), map: typeof row.map==="string" ? row.map.slice(0,100) : null,
        occupied, bots:count(row.bots ?? null), capacity, kind: match ? "match" : "server",
        observedAt, expiresAt,
        ...(row.id.startsWith("mohaa:") ? { sourceLabel: "333networks" } : {}),
      });
    }
  }
  cards.sort((a,b) => (b.occupied ?? -1) - (a.occupied ?? -1) || a.id.localeCompare(b.id));
  const revision = digest([sources, cards]);
  const offset = cursor ? cards.findIndex(c => revision + "." + c.id === cursor) + 1 : 0;
  if (cursor && !offset) return null;
  const items = cards.slice(offset, offset + limit);
  return {
    items, revision, total: cards.length, sources,
    ...(offset + limit < cards.length ? { cursor: revision + "." + items.at(-1)!.id } : {}),
  };
}
