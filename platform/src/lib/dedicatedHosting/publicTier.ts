/**
 * The PlayBound Dedicated plan as the public pages show it: /hosting, the
 * per-game /hosting/[game] pages and the sitemap.
 *
 * A cache boundary (Cache Components will not read the database during a
 * prerender otherwise), tagged so an admin save shows at once. Falls back to
 * the launch defaults when there is no database — local dev and the build —
 * rather than failing the page. Reading never writes (see tier.ts).
 */
import { cacheLife, cacheTag } from "next/cache";
import { DEDICATED_ONLY_GAMES, getHostableGame } from "@/lib/gameHost/catalog";
import { allowedSlotSizes, BASIC_DEFAULTS, getTier, type HostingTier, type HostingTierKey } from "./tier";
import { rentalProfileAllowed } from "./pendingGames";

export const HOSTING_TIER_TAG = "hosting-tier";

export async function loadPublicTier(key: HostingTierKey = "basic"): Promise<{ tier: HostingTier; live: boolean }> {
  "use cache";
  cacheLife("minutes");
  cacheTag(HOSTING_TIER_TAG, "hosting-inventory", "catalog", "games", "editions");
  try {
    return { tier: await getTier(key), live: true };
  } catch {
    const unavailable = process.env.MONGODB_URI?.startsWith("mongodb");
    const fallback = {
      ...BASIC_DEFAULTS,
      key,
      name: `PlayBound Dedicated ${key === "basic" ? "Basic" : key === "pro" ? "Pro" : "Extreme"}`,
      salesEnabled: false,
      startsDisabled: false,
      minAllocation: 4,
      allocationIncrement: 4,
      maxSlotsSold: 32,
      maxSavedServers: 10,
      packages: key !== "basic" ? [] : BASIC_DEFAULTS.packages.map((p) => ({ ...p, currency: "usd", enabled: true, stripePriceId: null })),
      games: unavailable ? [] : BASIC_DEFAULTS.games.map((g) => ({
        ...g,
        enabled: true,
        newServerCreationEnabled: true,
        existingServerStartEnabled: true,
        allowedMods: [],
      })),
    } as unknown as HostingTier;
    return { tier: fallback, live: false };
  }
}

export type PublicHostingGame = { gameSlug: string; title: string; hasBase?: boolean; editions: string[]; options?: { slug: string; name: string; min: number; max: number }[] };

/** Games on sale for new servers, one entry per game (editions folded in). */
export function publicGames(tier: HostingTier): PublicHostingGame[] {
  const byGame = new Map<string, PublicHostingGame>();
  for (const g of tier.games || []) {
    if (g.enabled === false || g.newServerCreationEnabled === false || !rentalProfileAllowed(g.profileKey)) continue;
    if (tier.arenaRevision && tier.salesEnabled && (
      !tier.regions.some(r=>r.salesEnabled&&g.supportedRegions.includes(r.key)) ||
      !tier.packages.some(p=>p.enabled!==false && allowedSlotSizes(tier,g,p.slots).length)
    )) continue;
    const [gameSlug, edition] = g.profileKey.split(":");
    const current = byGame.get(gameSlug) || {
      gameSlug,
      title: getHostableGame(gameSlug)?.title || DEDICATED_ONLY_GAMES[gameSlug]?.title || gameSlug,
      hasBase: false,
      editions: [] as string[],
    };
    if (!edition || edition === "base") current.hasBase = true;
    else if (!current.editions.includes(edition)) current.editions.push(edition);
    byGame.set(gameSlug, current);
  }
  return [...byGame.values()].sort((a, b) => a.title.localeCompare(b.title));
}
