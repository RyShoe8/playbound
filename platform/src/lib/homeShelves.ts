import type { Game } from "./data/types";
import type { Edition } from "./editionTypes";
import type { CatalogModPublic } from "./mods";
import { hasLauncherDetail } from "./launcherEditionEligibility";
import { isBaseGameEditionRow } from "./editionRedirects";
import { tierFor, type GameTierMap } from "./access/tierMap";

// The first 24 additions can all be for one paid Windows game. Retain a full
// shelf per access/device combination while keeping the original release order.
// The last slice belongs to the client, after the player's filters.
export function newestByAudience<T extends { game: Game; item: { slug: string; createdAt?: string; platforms?: string[] } }>(
  rows: T[], tiers: GameTierMap, limit = 8,
): T[] {
  const counts = new Map<string, number>();
  return rows.map(row => ({ row, date: Date.parse(row.item.createdAt || "") }))
    .filter(entry => Number.isFinite(entry.date))
    .sort((a, b) => b.date - a.date || a.row.item.slug.localeCompare(b.row.item.slug))
    .flatMap(({ row }) => {
      const { game, item } = row;
      const key = JSON.stringify([tierFor(tiers, game.slug).tier, game.platforms, !!game.browserPlayable,
        game.steamDeck, item.platforms ?? []]);
      const count = counts.get(key) ?? 0;
      if (count >= limit) return [];
      counts.set(key, count + 1);
      return [row];
    });
}

// Old gameplay records use both a null edition and a generated official row
// for the same base game. Keep the highest ranked one and retain real editions.
export function popularHomeEntries(rows: { game: Game; edition: Edition | null }[]) {
  const seen = new Set<string>();
  return rows.flatMap(({ game, edition }) => {
    const base = !edition || edition.virtual || edition.slug === "official" ||
      (edition.slug === "default" && edition.type === "official");
    if (!base && !hasLauncherDetail(edition)) return [];
    const key = game.slug + "/" + (base ? "" : edition.slug);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ game, edition: base ? null : edition }];
  });
}

export function homeShelves(games: Game[], byGame: Map<string, Edition[]>, mods: CatalogModPublic[], tiers: GameTierMap) {
  const bySlug = new Map(games.map(game => [game.slug, game]));
  const editions = newestByAudience(games.flatMap(game => (byGame.get(game.slug) || [])
    .filter(e => hasLauncherDetail(e) && !isBaseGameEditionRow(e) && !e.id.startsWith("seed:"))
    .map(item => ({ game, item }))), tiers);
  const additions = newestByAudience(mods.flatMap(item => {
    const game = bySlug.get(item.baseGameSlug);
    return game ? [{ game, item }] : [];
  }), tiers);
  return { editions, mods: additions, bySlug };
}
