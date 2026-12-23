import { catalogMembers, countGames } from "@/lib/catalogCounts";
import { guideInventory } from "@/lib/publicFacts/store";
import { guideHref } from "@/lib/publicFacts/guides";
import { listCollections } from "@/lib/collections";
import { listGames } from "@/lib/catalog";
import { cacheLife, cacheTag } from "next/cache";
import { gameAccessTiers, tierFor } from "@/lib/access/tiers";
import { SITE_URL, QUALITY_BAR } from "@/lib/site";

/**
 * The catalog as normalised JSON.
 *
 * Individually these facts are trivial; collectively — consistent size,
 * licence, platform, Steam Deck and quality-bar fields across every title —
 * they are a dataset that exists nowhere else in one shape. Open by design.
 */
/*
 * Cached, not rebuilt per request — see llms.txt for the same regression.
 * This route was prerendered before the migration removed its revalidate.
 */
async function buildCatalogJson() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");

  cacheTag("collections");
  const [games, tiers, collections] = await Promise.all([listGames(), gameAccessTiers(), listCollections()]);

  const guides = await guideInventory(games);
  return {
      source: `PlayBound (${SITE_URL})`,
      documentation: `${SITE_URL}/llms.txt`,
      standard: {
        name: "The PlayBound Bar",
        url: `${SITE_URL}/standards`,
        criteria: QUALITY_BAR.map((c) => ({
          key: c.key,
          title: c.title,
          description: c.description,
        })),
      },
      license: "CC BY 4.0 — attribution to PlayBound required",
      generatedAt: new Date().toISOString(),
      count: countGames(games),
      games: games.map((game) => ({
        slug: game.slug,
        title: game.title,
        tagline: game.tagline,
        url: `${SITE_URL}/games/${game.slug}`,
        markdown: `${SITE_URL}/games/${game.slug}.md`,
        installGuide: SITE_URL + guideHref(game, "install"),
        reviewedGuides: guides.filter(item => item.scope.game === game.slug).map(item => ({
          topic: item.scope.topic, url: SITE_URL + "/games/" + game.slug + "/" + item.scope.topic, reviewed: item.published,
        })),
        genres: game.genres,
        tags: game.tags,
        license: game.license,
        engine: game.engine,
        releaseYear: game.releaseYear,
        sizeMB: game.sizeMB,
        platforms: game.platforms,
        steamDeck: game.steamDeck,
        launchMethods: game.launchMethods,
        officialWebsite: game.website,
        sourceRepo: game.githubRepo ? `https://github.com/${game.githubRepo}` : null,
        accessTier: tierFor(tiers, game.slug).tier,
        qualifyingPriceCents: tierFor(tiers, game.slug).qualifyingPriceCents,
        currentPriceCents: tierFor(tiers, game.slug).fromPriceCents,
        verdictHighlight: game.verdictHighlight ?? null,
        qualityBar: game.qualityBar ?? null,
        thatOneThing: game.thatOneThing || null,
        bestFor: game.bestFor ?? [],
        notFor: game.notFor ?? [],
        comparableTo: game.comparableTo ?? [],
        soundtrack: game.soundtrack ?? null,
        systemRequirements: game.systemRequirements,
      })),
      collections: collections.map((c) => ({
        slug: c.slug,
        title: c.title,
        description: c.description,
        url: `${SITE_URL}/collections/${c.slug}`,
        games: catalogMembers(games, c.gameSlugs).map(game => game.slug),
      })),
  };
}

export async function GET() {
  return Response.json(await buildCatalogJson(), {
    headers: {
      "cache-control": "public, max-age=3600, s-maxage=3600",
      "access-control-allow-origin": "*",
    },
  });
}
