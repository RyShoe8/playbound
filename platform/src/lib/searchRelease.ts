/**
 * Which public pages are open to search engines.
 *
 * Google had indexed 2 of about 1,400 pages, so the site is released in batches:
 * the strongest pages first, more once those are indexed. A page that is not on
 * this list still works for visitors, but carries `noindex, follow` and stays out
 * of the sitemap. New games, editions, mods and guides start out held.
 *
 * The /play-with-friends pages stay held for good: they are written directions, and
 * PlayBound's answer is to join a party, pick a game and play.
 *
 * To open a page, add it here. To take it out of search, remove it. Do not block
 * held pages in robots.ts: a crawler has to fetch a page to see its noindex.
 */

/** Batch 1: pages with a fixed address. */
const PAGES = [
  "/",
  "/discover",
  "/launcher",
  "/connect",
  "/multiplayer",
  "/events",
  "/standards",
  "/about",
  "/open-platform",
  "/blog/why-i-built-playbound",
  "/hosting",
  // Hidden until multiPassPublic is on; until then the page sets its own noindex.
  "/multi-pass",
  // The three guide pages on the new templates.
  "/compare/mindustry-vs-factorio",
  "/collections/best-couch-coop",
  "/alternatives/diablo",
];

/** Batch 1: game pages with enough on them and little search competition. */
const GAMES = [
  "openra", "0ad", "openarena", "xonotic", "assaultcube", "battle-for-wesnoth", "warzone-2100",
  "freeciv", "veloren", "teeworlds", "bombsquad", "supertuxkart", "unvanquished", "hedgewars",
  "red-eclipse", "openhv", "openclonk", "c-dogs-sdl", "ysoccer", "triplea", "dune-legacy",
  "unknown-horizons", "hurry-curry", "hypersomnia", "mrboom", "opentyrian-2000", "freedoom",
  "battlefield-1942-anthology", "medal-of-honor-allied-assault",
  "soldier-of-fortune-platinum-edition", "f-e-a-r-platinum", "ground-control-anthology",
  "ground-control-2-operation-exodus", "sudden-strike-2-gold", "disciples-2-gold",
  "dungeon-keeper-gold", "heroes-of-might-and-magic-3-complete", "stronghold-crusader-hd",
  "star-wars-galactic-battlegrounds-saga", "diablo-hellfire", "holocure", "crimson-skies",
  "mechwarrior-3", "baseball-stars-2", "openciv3", "openttd", "mindustry", "luanti",
  "re-volt-rvgl", "flightgear", "wolfenstein-enemy-territory", "cry-of-fear",
  "space-station-14", "marathon-2", "seven-kingdoms-ancient-adversaries", "morrowind",
  "quake-ii-enhanced", "shattered-pixel-dungeon", "firestorm", "factorio",
];

/**
 * Batch 1 hosting pages that still need their own text. They stay held: move a
 * slug into OPEN_HOSTING once its page says something its neighbours do not.
 */
export const HOSTING_TO_IMPROVE = [
  "basic", "pro", "extreme", "mindustry", "factorio", "openra", "luanti", "0ad", "openttd",
  "morrowind", "medal-of-honor-allied-assault", "battlefield-1942-anthology", "teeworlds",
  "space-station-14", "xonotic", "openarena", "veloren", "supertuxkart", "bombsquad",
  "quake-ii-enhanced", "freeciv", "warzone-2100", "hedgewars", "battle-for-wesnoth",
  "hypersomnia", "unvanquished",
];

const OPEN_HOSTING: string[] = [];

export const OPEN_PATHS: ReadonlySet<string> = new Set([
  ...PAGES,
  ...GAMES.map((slug) => `/games/${slug}`),
  ...OPEN_HOSTING.map((slug) => `/hosting/${slug}`),
]);

/** Takes a canonical path or a full URL. Query strings and trailing slashes are ignored. */
export function isOpenToSearch(pathOrUrl: string): boolean {
  const { pathname } = new URL(pathOrUrl, "https://playbound.club");
  return OPEN_PATHS.has(pathname.replace(/\/+$/, "") || "/");
}
