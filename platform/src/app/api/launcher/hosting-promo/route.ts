import { panelTour } from "@/lib/dedicatedHosting/panelTour";
import { NextResponse } from "next/server";
import { CONTIGUOUS_US_STATE_PATHS } from "@/components/hosting/usStates";
import { regionMapPoint } from "@/components/hosting/HostingRegionMap";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { hostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import { loadHostingInventory } from "@/lib/dedicatedHosting/inventory";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { hostingChoices, featuredServers, serverChoiceCount, rankedHostingGames } from "@/lib/dedicatedHosting/publicLineup";
import { packageLineup } from "@/lib/dedicatedHosting/packageLineup";
import { loadPublicTier } from "@/lib/dedicatedHosting/publicTier";

/**
 * Everything the website's /hosting page shows, as JSON, so the launcher's My
 * servers page can draw the same promo for a player without an active plan.
 * Public and read-only: it is the same data the public page renders.
 */
const FEATURES = [
  "Switch games whenever you want",
  "Split slots across several servers",
  "Back up and restore supported worlds",
  "Manage maps and players from PlayBound",
  "List public servers on PlayBound.club",
];

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const [basic, marketing, inventory, popular] = await Promise.all([
    loadPublicTier("basic"),
    loadHostingMarketing(),
    loadHostingInventory(),
    mostPopularGameSlugs(1000).catch(() => [] as string[]),
  ]);
  const games = rankedHostingGames(await packageLineup(basic.tier, basic.live), inventory, popular);
  const art = await hostingGameArt(games.map((game) => game.gameSlug));
  const packages = [...basic.tier.packages].filter((pkg) => pkg.enabled !== false).sort((a, b) => a.order - b.order);
  const salesRegion = basic.tier.regions.find((region) => region.salesEnabled);
  const STATIC = new Set(["openra", "xonotic", "supertuxkart", "mindustry", "openttd", "warzone-2100", "hedgewars"]);
  const absolute = (value?: string | null) => (value ? (value.startsWith("http") ? value : `${origin}${value}`) : null);
  return NextResponse.json(
    {
      panelTour,
      hero: featuredServers(games).map(({ gameSlug: slug, title: name }) => ({ slug, name, cover: absolute(art[slug]?.coverImage) })).filter(g => g.cover),
      partyGames: marketing.partyGames.map(({slug, title, coverImage, origin, editions}) => ({ slug, title, cover: absolute(coverImage), origin, editions })),
      boost: marketing.boost,
      features: [...FEATURES, "All party games included", ...(marketing.boost.enabled ? ["+" + marketing.boost.seats + " Party Boost per party, subject to game limits and capacity"] : [])],
      available: basic.live && basic.tier.salesEnabled,
      region: salesRegion?.label || "US Central",
      regionKey: salesRegion?.key || "",
      packages: packages.map((pkg) => ({ slots: pkg.slots, priceCents: pkg.priceCents })),
      gameCount: games.length,
      editionCount: serverChoiceCount(games) - games.length,
      serverChoiceCount: serverChoiceCount(games),
      games: games.map((game) => ({
        slug: game.gameSlug,
        title: game.title,
        editions: game.editions,
        choices: hostingChoices(game),
        options: game.options,
        cover: absolute(art[game.gameSlug]?.coverImage || (STATIC.has(game.gameSlug) ? `/games/${game.gameSlug}/cover.webp` : null)),
      })),
      regions: basic.tier.regions.filter((region) => region.salesEnabled).map((region) => ({
        key: region.key,
        label: region.label,
        point: region.latitude != null && region.longitude != null ? regionMapPoint(region.latitude, region.longitude) : null,
      })),
      statePaths: CONTIGUOUS_US_STATE_PATHS,
    },
    { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=60", "Access-Control-Allow-Origin": "*" } }
  );
}
