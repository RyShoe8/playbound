import baseEditionAliases from "./data/baseEditionAliases.json";

// Rows that repeat the base game's own launch option. The launcher uses
// the same list to discard stale choices when starting from an offline cache.
export function repeatsBaseGame(gameSlug: string, editionSlug: string): boolean {
  return baseEditionAliases.includes(`${gameSlug}/${editionSlug}`);
}

/**
 * Editions that were retired, and where their URLs now go.
 *
 * A retired edition's page would otherwise 404 for everyone who bookmarked or
 * linked it. Values are paths relative to /games/<game>.
 */
const RETIRED_EDITION_REDIRECTS: Readonly<Record<string, string>> = {
  // The "PlayBound Edition" of Daggerfall was the same package as Daggerfall Unity.
  "daggerfall/playbound-remastered": "/editions/daggerfall-unity",
  // Listed an unlock claim PlayBound cannot deliver on a live service.
  "quake-champions/qc-champions-pack": "",
  // Each only repeated its game, so the game's own page now stands for it.
  "quake-champions/qc-steam": "",
  "genshin-impact/genshin-pc-hoyoplay": "",
  "dota-2/dota-2-steam": "",
  "ysoccer/ysoccer-portable": "",
  "dune-legacy/modern-engine": "",
  "daggerfall/classic-dos": "",
  "triplea/triplea-official": "",
  "trigger-rally/trigger-rally-portable": "",
  // Browser games with nothing but their own website as an "edition".
  "gamebuddies-io/browser": "",
  "pixreveal/browser": "",
  // The Steam row was the game itself; the "competitive profile" installed the
  // same Steam app and applied none of the settings it described.
  "strikers-club/strikers-club-steam": "",
  "strikers-club/strikers-club-pro": "",
};

/** The game-relative path a retired edition now lives at, or null if it was never retired. */
export function retiredEditionRedirect(gameSlug: string, editionSlug: string): string | null {
  if (repeatsBaseGame(gameSlug, editionSlug)) return `/games/${gameSlug}`;
  const target = RETIRED_EDITION_REDIRECTS[`${gameSlug}/${editionSlug}`];
  return target === undefined ? null : `/games/${gameSlug}${target}`;
}

/**
 * Editions whose slug changed. Parties, library entries and links saved under
 * the old slug keep working, because lookups resolve it to the current one.
 */
const RENAMED_EDITION_SLUGS: Readonly<Record<string, string>> = {
  "deus-ex-goty-edition/playbound-hx-coop": "hx-coop",
  "deus-ex/playbound-hx-coop": "hx-coop",
  "dune-legacy/playbound-edition": "recommended-setup",
  "ground-control-2-operation-exodus/playbound-essentials": "gc2-essentials",
  "ground-control-anthology/playbound-connect": "online-lan",
  "heroes-of-might-and-magic-3-complete/playbound-hd-multiplayer": "hd-mod",
  "holocure/playbound": "multiplayer-mod",
  "stronghold-crusader-hd/ucp3-playbound": "ucp3",
  "the-ur-quan-masters/uqm-playbound-edition": "uqm-08",
  // Valve asked the project to drop the name Team Fortress 2 Classic in December 2025.
  "team-fortress-2/tf2-classic": "tf2-classified",
};

/** The slug an edition goes by now; unchanged if it was never renamed. */
export function currentEditionSlug(gameSlug: string, editionSlug: string): string {
  return RENAMED_EDITION_SLUGS[`${gameSlug}/${editionSlug}`] ?? editionSlug;
}

/** The generated base edition is the game itself, not a second public page. */
export function editionPagePath(gameSlug: string, edition: { slug: string; virtual: boolean }): string {
  const base = `/games/${gameSlug}`;
  return edition.virtual || !edition.slug
    ? base
    : `${base}/editions/${currentEditionSlug(gameSlug, edition.slug)}`;
}

/**
 * The base game is synthesized, never stored. A row for it has to be curated
 * twice and adds a choice that is not one, so new ones are refused.
 */
export function isBaseGameEditionRow(edition: { gameSlug?: string | null; slug?: string | null; type?: string | null }): boolean {
  // Mojang ships two distinct clients with incompatible vanilla server protocols.
  if (edition.gameSlug === "minecraft" && (edition.slug === "java" || edition.slug === "bedrock")) return false;
  return edition.slug === "official" || edition.type === "official";
}
