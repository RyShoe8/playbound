/**
 * Store-owned games (imported Steam, GOG, Epic… libraries) shown as cards in
 * the Owned library grid, alongside PlayBound games. Mirrors the rules in
 * public/library-owned/owned.mjs, which the launcher uses.
 */
export type OwnedStoreGame = { store: string; id: string; title: string; coverUrl?: string; playniteId?: string };

/** Short store key used in the card's slug, so the Sources filter can match it. */
export function ownedStoreKey(store: string): string {
  if (/^steam$/i.test(store)) return "steam";
  if (/^gog(?:\.com| galaxy)?$/i.test(store)) return "gog";
  if (/^epic(?: games(?: store)?)?$/i.test(store)) return "epic";
  if (/^(?:xbox(?: game pass)?|microsoft(?: store)?|windows store)$/i.test(store)) return "xbox";
  return store.toLowerCase().replace(/[^a-z0-9]+/g, "") || "store";
}

export function ownedStoreSlug(game: OwnedStoreGame): string {
  return `custom-${ownedStoreKey(game.store)}-${game.id.replace(/[^A-Za-z0-9_.-]+/g, "_")}`;
}

export function ownedStoreCover(game: OwnedStoreGame): string {
  if (game.coverUrl) return game.coverUrl;
  const key = ownedStoreKey(game.store);
  if ((key === "steam" || key === "gog") && /^[1-9]\d{0,15}$/.test(game.id)) return `/api/library/artwork/custom-${key}-${game.id}`;
  if (key === "xbox" && /^[a-z0-9]{12}$/i.test(game.id)) return `/api/library/artwork/custom-xbox-${game.id.toUpperCase()}`;
  return `/api/library/artwork/custom-title-lookup?title=${encodeURIComponent(game.title)}`;
}

export function ownedStoreActions(game: { store: string; id: string; playniteId?: string }): [string, string][] {
  const actions: [string, string][] = [];
  if (/^steam$/i.test(game.store) && /^\d+$/.test(game.id)) actions.push(["Install via Steam", `steam://install/${game.id}`]);
  else if (/^gog(?:\.com)?$/i.test(game.store) && /^\d+$/.test(game.id)) actions.push(["Open in Galaxy", `goggalaxy://openGameView/${game.id}`]);
  if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(game.playniteId || "")) {
    actions.push(["Open in Playnite", `playnite://playbound-library/manage/${game.playniteId}`]);
  }
  return actions;
}

/** One entry per store game across every imported list, A–Z. */
export function uniqueOwnedStoreGames(libraries: { games?: OwnedStoreGame[] }[]): OwnedStoreGame[] {
  const unique = new Map<string, OwnedStoreGame>();
  for (const library of libraries) for (const game of library.games || []) {
    if (!game?.store || !game.id || !game.title) continue;
    const key = JSON.stringify([game.store.toLowerCase(), game.id]);
    const previous = unique.get(key);
    unique.set(key, { ...game, playniteId: game.playniteId || previous?.playniteId, coverUrl: game.coverUrl || previous?.coverUrl });
  }
  return [...unique.values()].sort((a, b) => a.title.localeCompare(b.title) || a.store.localeCompare(b.store));
}
