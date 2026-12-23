import { countServerOptions } from "../catalogCounts";
import type { PublicHostingGame } from "./publicTier";
import type { HostingInventoryGame } from "./inventory";

/** Popularity comes from live playtime, with the catalog's install-count fallback. */
export function rankedHostingGames(
  enrolled: PublicHostingGame[],
  inventory: HostingInventoryGame[],
  popularSlugs: string[],
): PublicHostingGame[] {
  const titles = new Map(inventory.map((game) => [game.gameSlug, game.title]));
  const rank = new Map(popularSlugs.map((slug, index) => [slug, index]));
  return enrolled.map((game) => ({ ...game, title: titles.get(game.gameSlug) || game.title }))
    .sort((a, b) => (rank.get(a.gameSlug) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.gameSlug) ?? Number.MAX_SAFE_INTEGER) || a.title.localeCompare(b.title));
}

const labels: Record<string,string> = {
  jk2mv: "JK2MV", tes3mp: "TES3MP", original: "Original", zandronum: "Zandronum",
  "playbound-hx-coop": "HX Co-op", ra2: "Red Alert 2", "tiberian-dawn-hd": "Tiberian Dawn HD",
  openmerc: "OpenMerc", openmohaa: "OpenMoHAA", "rvgl-online": "RVGL Online",
};

export function hostingChoices(game: PublicHostingGame) {
  if (game.options) return game.options.map(o => o.name);
  const names = game.editions.map(slug => labels[slug] || slug.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()));
  return game.hasBase === false ? names : ["Base game", ...names];
}

export function serverChoiceCount(games: PublicHostingGame[]) {
  return lineupCounts(games).serverChoiceCount;
}

export function lineupCounts(games: PublicHostingGame[]) {
  return countServerOptions(games.flatMap(game => {
    const choices = game.options?.map(o => o.slug) ??
      [...(game.hasBase === false ? [] : [""]), ...game.editions];
    return choices.map(slug => ({ key: game.gameSlug + ":" + (slug || "base") }));
  }));
}

/** What a plan runs that the plan below it does not, one entry per game with only the new versions. */
export function addedOptions(games: PublicHostingGame[], lower: PublicHostingGame[]): PublicHostingGame[] {
  const below = new Map(lower.map((game) => [game.gameSlug, game]));
  return games.flatMap((game) => {
    const base = below.get(game.gameSlug);
    if (!base) return [game];
    if (!game.options || !base.options) return [];
    const had = new Set(base.options.map((option) => option.slug));
    const options = game.options.filter((option) => !had.has(option.slug));
    return options.length ? [{ ...game, options, hasBase: options.some((o) => !o.slug),
      editions: options.map((o) => o.slug).filter(Boolean) }] : [];
  });
}

export function featuredServers(games: PublicHostingGame[]) {
  const picks = ["star-wars-jedi-knight-ii", "fistful-of-frags", "no-more-room-in-hell", "vintage-story", "openra", "openspades", "unreal-tournament", "counter-strike-source"];
  return [...games].sort((a,b) => Number(picks.includes(b.gameSlug)) - Number(picks.includes(a.gameSlug))).slice(0,8);
}

export function forPackage(games: PublicHostingGame[], slots: number): PublicHostingGame[] {
  if (!slots) return games;
  return games.flatMap(game => {
    if (!game.options) return [game];
    const options = game.options.filter(o => o.min <= slots);
    return options.length ? [{ ...game, options, hasBase: options.some(o => !o.slug),
      editions: options.map(o => o.slug).filter(Boolean) }] : [];
  });
}
