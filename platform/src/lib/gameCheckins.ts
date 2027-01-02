// Clients outside the launcher cannot provide a process heartbeat.
// Only offer voluntary, separately labelled counts for reviewed routes.
// Browser lobbies, shared runtimes and disc builds have no reliable
// global population feed. Private playtests use the same expiring, voluntary
// sessions as the public page with the existing admin-only access check.
const manualSessions = [
  // The Rekindled updater can stay open between sessions. The original
  // Steam game's count doesn't describe this separate community world.
  "closed-beta-sign-up-firefall-rekindled-january-1-2027",
  // Community editions and shared runtimes cannot identify an individual
  // game reliably. Only count explicit check-ins on its own catalog page.
  "resident-evil", "stalker-anomaly", "crossed-swords",
  "kizuna-encounter-super-tag-battle", "mutation-nation", "ninja-commando",
  "mechwarrior-2-mercenaries", "hindstrike-homebrew-retroarch",
  "medieval-lands",
  "valor-mmo",
  "mechwarrior-3",
  // Table codes, private worlds, community launchers and legacy disc
  // sessions do not provide a complete public server population.
  "bigboard-games",
  "hytale",
  "path-of-titans",
  "monster-hunter-frontier",
  "cossacks-anthology",
  "motocross-madness-2",
  "bfme-arena",
  "gartic-phone-the-telephone-game",
  "graalonline",
  "grand-prix-racing-online-a-free-online-f1-manager-game",
  "sensible-world-of-soccer",
  "top-eleven-be-a-football-manager",
  "tribes-2",
  "offroad-recomp",
  "carnage3d",
  "formula-max",
  "dune-2000",
  "metal-slug-2",
  "metal-slug-4",
  "road-rash-30th-anniversary-edition",
  "feudlock",
  "no-plates",
  "far-worlds",
  "vidrip-party",
];

const supported = new Set([
  ...manualSessions,
  "battle-drones", "bigboard", "call-of-duty-mobile", "frontline-zero",
  "gamebuddies-io", "wild-rift", "panzer-marshal", "pixreveal", "pokemon-redstone",
  // The revival's downloadable client is a patcher. Its process lifetime
  // cannot tell us whether someone is in the game. https://pdod.dev/
  "pokemon-dawn-of-darkness",
  // Community clients can outlive a match or use a shared game executable.
  // Count only explicit sessions, never the parent Steam game or patcher.
  "eden-daoc-net-fight-for-your-realm", "mechwarrior-living-legends", "populous-reincarnated",
  // Steel Legions uses a Java micro-client, so a Java process is ambiguous.
  "steel-legions",
  // Wings installs a Source mod. The SDK's player total covers other mods too.
  "pre-fortress-2",
  "poolsim", "property-rush", "tinywind", "warframe-mobile", "zeldamon",
]);

// These clients have usable acquisition routes but no reliable process or
// server count. Admins can check in during an internal catalog play session.
const internalSessions = new Set([
  "battle-drones",
  ...manualSessions,
  "frontline-zero", "pokemon-redstone", "eden-daoc-net-fight-for-your-realm",
  "mechwarrior-living-legends", "populous-reincarnated",
]);

export function hasInternalCheckins(slug: string, status?: string) {
  return (status === "draft" || status === "watchlist" || status === "playtest") && internalSessions.has(slug) && supported.has(slug);
}

export function hasCheckins(slug: string) {
  return supported.has(slug);
}

export function activeCheckins(slug: string, now: Date) {
  return { slug, expiresAt: { $gt: now } };
}

export function checkinChange(userId: string, slug: string, now: Date) {
  return {
    identity: { _id: userId },
    data: { slug, expiresAt: new Date(now.getTime() + 15 * 60_000) },
    removal: { _id: userId, slug },
  };
}
