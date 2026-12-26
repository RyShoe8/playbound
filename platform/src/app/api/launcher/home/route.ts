import { hasLauncherDetail } from "@/lib/launcherEditionEligibility";
import { NextResponse } from "next/server";
import { listGamesNewestFirst } from "@/lib/catalog";
import { weeklyPopular } from "@/lib/weeklyPopular";
import { listMods, toModCard } from "@/lib/mods";
import { homeShelves } from "@/lib/homeShelves";
import { gameAccessTiers } from "@/lib/access/tiers";
import { listEditionsForGames } from "@/lib/editions";

// Public editorial selections. Account, installs and native actions stay local.
export async function GET() {
  const [games, popular, mods, tiers] = await Promise.all([
    listGamesNewestFirst(), weeklyPopular(), listMods({ view: "card" }), gameAccessTiers(),
  ]);
  const editionsByGame = await listEditionsForGames(games);
  const shelves = homeShelves(games, editionsByGame, mods, tiers);
  const editions = shelves.editions.map(({game, item: e}) => ({
    gameSlug: game.slug,
    edition: { id: e.id, slug: e.slug, name: e.name, virtual: e.virtual, type: e.type,
      shortDescription: e.shortDescription, platforms: e.platforms, createdAt: e.createdAt,
      coverImage: e.branding.heroImage || e.branding.logo || game.coverImage },
  }));
  // Keep publication order: latest released on PlayBound, not original release year.
  const released = games.filter(game => game.releaseYear <= new Date().getFullYear());
  return NextResponse.json({
    released: released.map(game => game.slug),
    popular: [...new Set(popular.map(({game}) => game.slug))],
    popularEditions: popular.map(({ game, edition }) => ({
      gameSlug: game.slug,
      edition: edition && hasLauncherDetail(edition) ? {
        slug: edition.slug,
        name: edition.name,
        coverImage: edition.branding.heroImage || edition.branding.logo || game.coverImage,
      } : null,
    })),
    editions,
    mods: shelves.mods.map(({item, game}) => ({...toModCard(item), createdAt: item.createdAt,
      baseGameTitle: game.title, baseGameCoverImage: game.coverImage })),
  }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600", "Access-Control-Allow-Origin": "*" } });
}
