import { experienceRollout } from "@/lib/experienceRollout";
import { isAlternateEdition } from "@/lib/editionTypes";
import { withPartyEligibility } from "@/lib/multiplayer/catalogParty";
import { partyEditionsForGames } from "@/lib/multiplayer/partyEditions.server";
import { countGames } from "@/lib/catalogCounts";
import type { Metadata } from "next";
import { Suspense } from "react";
import { listGames, listGamesNewestFirst } from "@/lib/catalog";
import { weeklyRanks, resolvePopular } from "@/lib/weeklyPopular";
import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import { DiscoverFilters } from "@/components/DiscoverFilters";
import DiscoverLoading from "./loading";
import { CatalogDirectory } from "@/components/CatalogDirectory";
import { pageMetadata } from "@/lib/seo";
import { toDiscoverListingGame } from "@/lib/discoverListing";
import { JsonLd, graph, breadcrumbSchema } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "Find a game to play tonight",
  description:
    "Find free games, bargains and old favorites. See what makes each one fun, what it runs on and how to play with friends.",
  path: "/discover",
});

export default async function DiscoverPage() {
  const includeTesting = await viewerCanSeeTesting();
  const catalog = listGames({ includeTesting });
  const [games, editions, ranks, newest] = await Promise.all([
    catalog, catalog.then(partyEditionsForGames), weeklyRanks(), listGamesNewestFirst(),
  ]);
  // Even testers should only see published titles in the public rankings.
  const wideArt = experienceRollout().wideArt;
  const popular = resolvePopular(ranks, new Map(newest.map(game => [game.slug, game])), editions);

  return (
    <div className="space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      {/*
        The catalog as a list entity, built from the same array the page
        renders — so what a crawler is told and what a visitor sees cannot
        drift apart as the catalog changes.
      */}
      <JsonLd
        data={graph(
          {
            "@type": "ItemList",
            name: "PlayBound Games",
            url: absoluteUrl("/discover"),
            numberOfItems: countGames(games),
            itemListElement: games.map((game, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: game.title,
              url: absoluteUrl(`/games/${game.slug}`),
            })),
          },
          breadcrumbSchema([{ name: "Games", path: "/discover" }])
        )}
      />
      <Suspense fallback={<DiscoverLoading />}>
        <DiscoverFilters intro={<p className="phone-hide mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Got an hour to yourself? Four friends waiting for you to pick something? Start with a genre, set your budget and see what runs on your computer. Look for That One Thing on each game page. It’s the reason we’d talk you into playing it.
          </p>} games={games.map(game => {
            const builds = editions.get(game.slug);
            const row = toDiscoverListingGame(withPartyEligibility(game, builds));
            if (wideArt) {
              const base = builds?.find(e => e.status === "active" && e.visibility === "public" && !isAlternateEdition(e));
              row.pickArt = base?.branding.heroImage || base?.branding.screenshots?.[0] || game.screenshots?.[0];
            }
            return row;
          })}
          popular={[...new Set(popular.map(({ game }) => game.slug))]} newest={newest.slice(0, 30).map(game => game.slug)} />
      </Suspense>

      <CatalogDirectory title="All games by name" entries={games.map((game) => ({
        title: game.title, href: `/games/${game.slug}`,
      }))} />
    </div>
  );
}

