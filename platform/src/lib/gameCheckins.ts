// Clients outside the launcher cannot provide a process heartbeat.
// Only offer voluntary, separately labelled counts for reviewed routes.
const supported = new Set([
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
  "poolsim", "property-rush", "tinywind", "warframe-mobile", "zeldamon",
]);

// These clients have usable acquisition routes but no reliable process or
// server count. Admins can check in during an internal catalog play session.
const internalSessions = new Set([
  "frontline-zero", "pokemon-redstone", "eden-daoc-net-fight-for-your-realm",
  "mechwarrior-living-legends", "populous-reincarnated",
]);

export function hasInternalCheckins(slug: string, status?: string) {
  return (status === "draft" || status === "watchlist") && internalSessions.has(slug) && supported.has(slug);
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
