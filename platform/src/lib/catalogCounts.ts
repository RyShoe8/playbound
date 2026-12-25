/** Count the resolved catalog scope (published, admin, filtered, etc.).
 * Never infer identity from display names, array length or edition count.
 * For options with both fields, gameSlug is the parent and slug is the edition.
 */
type GameRef = string | { gameSlug: string } | { slug: string };
function id(game: GameRef) {
  return (
    typeof game === "string"
      ? game
      : "gameSlug" in game
        ? game.gameSlug
        : game.slug
  ).trim();
}

export function uniqueGames<T extends GameRef>(games: readonly T[]): T[] {
  const seen = new Map<string, T>();
  for (const game of games) {
    const slug = id(game);
    if (slug && !seen.has(slug)) seen.set(slug, game);
  }
  return Array.from(seen.values());
}

export function countGames(games: readonly GameRef[]) {
  return uniqueGames(games).length;
}

/** Apply to published rows before comparing any public totals. */
export function visibleCatalogGames<T extends { slug: string; playboundSupported?: boolean }>(rows: readonly T[]) {
  const games = uniqueGames(rows.filter(g => g.playboundSupported !== false));
  // Keep the old standalone download available until its parent is visible.
  return games.some(g => g.slug === "mechwarrior-3") ? games.filter(g => g.slug !== "unmech3") : games;
}

/** Count each game once per genre, feature, developer or other facet. */
export function gameCountsBy<T extends GameRef>(
  games: readonly T[],
  keys: (game: T) => readonly string[],
) {
  const counts = new Map<string, number>();
  for (const game of uniqueGames(games)) {
    for (const key of new Set(keys(game))) {
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

/** Resolve references against visible games before counting or rendering. */
export function catalogMembers<T extends { slug: string }>(
  games: readonly T[],
  slugs: readonly string[],
) {
  const index = new Map(games.map((game) => [game.slug, game]));
  return uniqueGames(slugs).flatMap((slug) => index.get(slug) ?? []);
}

export function countServerOptions(rows: readonly { key: string }[]) {
  const keys = uniqueGames(rows.map((row) => row.key));
  return {
    gameCount: countGames(keys.map((key) => key.split(":")[0])),
    editionCount: keys.filter(
      (key) => key.includes(":") && !key.endsWith(":base"),
    ).length,
    serverChoiceCount: keys.length,
  };
}
