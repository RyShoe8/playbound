import { launcherArt } from "@/lib/artwork/card";
import { editionIdentifier } from "@/lib/editionIdentifier";
import { NextResponse } from "next/server";
import { listGamesNewestFirst } from "@/lib/catalog";
import { weeklyRanks, resolvePopular } from "@/lib/weeklyPopular";
import { listMods, toModCard } from "@/lib/mods";
import { homeShelves, popularHomeEntries } from "@/lib/homeShelves";
import { gameAccessTiers } from "@/lib/access/tiers";
import { partyEditionsForGames } from "@/lib/multiplayer/partyEditions.server";

// Public editorial selections. Account, installs and native actions stay local.
export async function GET() {
  const roster = listGamesNewestFirst();
  const [games, editionsByGame, ranks, mods, tiers] = await Promise.all([
    roster, roster.then(partyEditionsForGames), weeklyRanks(), listMods({ view: "card" }), gameAccessTiers(),
  ]);
  const shelves = homeShelves(games, editionsByGame, mods, tiers);
  const popular = resolvePopular(ranks, shelves.bySlug, editionsByGame);
  const editions = shelves.editions.map(({game, item: e}) => ({
    gameSlug: game.slug,
    edition: { linkedArt: launcherArt(e.linkedArt), id: e.id, slug: e.slug, name: e.name, virtual: e.virtual, type: e.type,
      shortLabel: editionIdentifier(e), shortDescription: e.shortDescription, platforms: e.platforms, createdAt: e.createdAt,
      releaseYear: e.releaseYear, features: e.features,
      coverImage: e.branding.heroImage || e.branding.logo || game.coverImage },
  }));
  // Keep publication order: latest released on PlayBound, not original release year.
  const released = games.filter(game => game.releaseYear <= new Date().getFullYear());
  return NextResponse.json({
    released: released.map(game => game.slug),
    popular: [...new Set(popular.map(({game}) => game.slug))],
    popularEditions: popularHomeEntries(popular).map(({ game, edition }) => ({
      gameSlug: game.slug,
      edition: edition ? {
        slug: edition.slug,
        name: edition.name, shortLabel: editionIdentifier(edition), shortDescription: edition.shortDescription,
        releaseYear: edition.releaseYear, features: edition.features, platforms: edition.platforms, linkedArt: launcherArt(edition.linkedArt),
        coverImage: edition.branding.heroImage || edition.branding.logo || game.coverImage,
      } : null,
    })),
    editions,
    mods: shelves.mods.map(({item, game}) => ({...toModCard(item), createdAt: item.createdAt,
      baseGameTitle: game.title, baseGameCoverImage: game.coverImage })),
  }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600", "Access-Control-Allow-Origin": "*" } });
}
