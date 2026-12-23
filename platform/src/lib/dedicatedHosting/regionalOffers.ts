import { cacheLife, cacheTag } from "next/cache";
import { offeredGames } from "./servers";
import { HOSTING_TIER_TAG } from "./publicTier";
import type { HostingTier } from "./tier";

// Use the same eligible profiles and slot limits as Create server, across all
// regions on sale. Checkout can further restrict the packages it recommends.
export async function regionalOffers(tier: HostingTier) {
  "use cache";
  cacheLife("minutes");
  cacheTag(
    HOSTING_TIER_TAG,
    "hosting-inventory",
    "catalog",
    "games",
    "editions",
  );
  const largest = Math.max(
    0,
    ...tier.packages.filter((p) => p.enabled !== false).map((p) => p.slots),
  );
  if (!largest) return [];
  return Promise.all(
    tier.regions
      .filter((r) => r.salesEnabled)
      .map(async (region) => ({
        region,
        offers: await offeredGames(tier, region.key, largest),
      })),
  );
}
