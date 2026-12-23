import { modAuthorsBySlug } from "./data/modAuthors";
import { guideInventory } from "@/lib/publicFacts/store";
import { guidePublished } from "@/lib/publicFacts/guides";
import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { listGames } from "@/lib/catalog";
import { listCollections } from "@/lib/collections";
import { listAllPublicEditions } from "@/lib/editions";
import { listDevelopers } from "@/lib/developers";
import { listMods } from "@/lib/mods";
import { modSourceUnavailable } from "@/lib/modSourceReview";
import { alternativePages } from "@/lib/data/alternatives";
import { availableComparisons } from "@/lib/comparisonsAvailable";
import { listWeeklyIssues } from "@/lib/weekly";
import { listPublishedBlogPosts } from "@/lib/blog";
import { listPublishedGear } from "@/lib/gear";
import { MULTIPLAYER_ADAPTERS } from "@/lib/multiplayer/adapters";
import { SITE_URL } from "@/lib/site";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { lastMod, newestUpdate } from "@/lib/sitemapDates";
import { hostingPageSlugs } from "@/lib/dedicatedHosting/packageLineup";
import { HOSTING_TIER_TAG } from "@/lib/dedicatedHosting/publicTier";

import { editionPagePath, retiredEditionRedirect } from "@/lib/editionRedirects";
import { gearPagePath } from "@/lib/pagePaths";

/**
 * The sitemap is split into sections so no single request has to read the whole
 * catalog. Each section loads only what it lists and is cached on its own, so a
 * cold build of one section does not wait for the others, crawlers can fetch the
 * small index immediately, and a catalog edit refreshes the sections it touches.
 *
 * Deliberately excludes /games/[slug]/play — it is a launch interstitial with no
 * standalone value that would compete with the game page itself.
 */
import type { SitemapSection } from "./sitemapIndex";
import { isOpenToSearch } from "@/lib/searchRelease";
export * from "./sitemapIndex";

type Entries = MetadataRoute.Sitemap;

async function gameSlugs(): Promise<{ slugs: Set<string>; games: Awaited<ReturnType<typeof listGames>> }> {
  const games = await listGames();
  return { slugs: new Set(games.map((g) => g.slug)), games };
}

async function pagesSection(): Promise<Entries> {
  "use cache";
  cacheLife("hours");
  cacheTag("collections");
  cacheTag("weekly");
  cacheTag("blog");
  const plans = ["basic","pro","extreme"] as const;
  cacheTag(HOSTING_TIER_TAG, "hosting-inventory", "games", "editions", "catalog");
  const [weekly, collections, blogPosts, hostingGames, comparisons] = await Promise.all([
    listWeeklyIssues(),
    listCollections(),
    listPublishedBlogPosts(),
    hostingPageSlugs(),
    availableComparisons(),
  ]);

  return [
    { url: SITE_URL, changeFrequency: "weekly", priority: 1.0 },
    { url: `${SITE_URL}/standards`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/deals`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/weekly`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/blog`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/discover`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/collections`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/mods`, changeFrequency: "weekly", priority: 0.7 },
    // The hubs that link the /alternatives/* and /compare/* pages.
    { url: `${SITE_URL}/alternatives`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/compare`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/gear`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE_URL}/multiplayer`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${SITE_URL}/connect`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/hosting`, changeFrequency: "weekly", priority: 0.8 },
    ...(multiPassPublic ? [{ url: `${SITE_URL}/multi-pass`, changeFrequency: "weekly" as const, priority: 0.8 }] : []),
    ...plans.map(key => ({ url: `${SITE_URL}/hosting/${key}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...hostingGames.map(slug => ({ url: `${SITE_URL}/hosting/${slug}`, changeFrequency: "monthly" as const, priority: 0.7 })),

    { url: `${SITE_URL}/play-with-friends`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/guides`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/controls`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/editions`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/guides/retroarch-netplay`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/guides/lan-over-internet`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/guides/phone-as-controller`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/launcher`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/open-platform`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/developers`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/community`, changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE_URL}/events`, changeFrequency: "weekly", priority: 0.5 },
    /*
     * Form pages (/events/create, /submit-game, /submit-mod, /submit-edition)
     * are left out on purpose. They hold a form and little else, so Google
     * reports them as "Crawled - currently not indexed", and a sitemap where
     * many submitted URLs are judged not worth indexing weakens its signal
     * for the catalog pages that are. They stay crawlable through site links.
     */
    { url: `${SITE_URL}/about`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, changeFrequency: "yearly", priority: 0.2 },
    ...weekly.map((i) => ({
      url: `${SITE_URL}/weekly/${i.slug}`,
      changeFrequency: "yearly" as const,
      priority: 0.7,
      ...lastMod(i.publishedAt),
    })),
    ...blogPosts.map((post) => ({
      url: `${SITE_URL}/blog/${post.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
      ...lastMod(post.updatedAt || post.publishedAt),
    })),
    ...alternativePages.map((p) => ({
      url: `${SITE_URL}/alternatives/${p.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...comparisons.map((c) => ({
      url: `${SITE_URL}/compare/${c.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    // The managed list, not the static seed: the database is the source of truth.
    ...collections.map((c) => ({
      url: `${SITE_URL}/collections/${c.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}

async function gamesSection(): Promise<Entries> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");
  const games = await listGames();
  const reviewed = await guideInventory(games);
  return games.flatMap((game) => {
    const base = `${SITE_URL}/games/${game.slug}`;
    const guides = (["install", "controls"] as const).filter(kind => guidePublished(game, kind));
    return [
      { url: base, changeFrequency: "weekly" as const, priority: 0.8, ...lastMod(game.updatedAt) },
      ...reviewed.filter(item => item.scope.game === game.slug).map(item => ({
        url: base + "/" + item.scope.topic, changeFrequency: "monthly" as const, priority: 0.6, ...lastMod(item.published),
      })),
      ...guides.map(kind => ({
        url: `${base}/${kind}`, changeFrequency: "monthly" as const, priority: 0.6, ...lastMod(game.updatedAt),
      })),
    ];
  });
}

/*
 * Editions and the play-with-friends pages hang off a game, so they share one
 * section and one game list. Individual event pages are deliberately absent:
 * they go stale within days and each one is noindex.
 */
async function editionsSection(): Promise<Entries> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");
  cacheTag("editions");
  const [{ slugs, games }, editions] = await Promise.all([gameSlugs(), listAllPublicEditions()]);
  // Only real, active editions are indexed. Unlisted, draft and hidden ones, and
  // the generated Official edition that would duplicate its game page, are not.
  const editionRoutes = editions
    .filter((e) => !e.virtual && e.slug && !retiredEditionRedirect(e.gameSlug, e.slug) && e.visibility === "public" && slugs.has(e.gameSlug) && (e.status === "active" || e.status === "coming_soon"))
    .map((e) => ({
      url: `${SITE_URL}${editionPagePath(e.gameSlug, e)}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
      ...lastMod(e.updatedAt),
    }));
  // Same gate the page itself uses: a curated multiplayer adapter and a live game.
  const playWithFriends = games
    .filter((g) => g.slug in MULTIPLAYER_ADAPTERS)
    .map((g) => ({
      url: `${SITE_URL}/play-with-friends/${g.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.7,
      ...lastMod(g.updatedAt),
    }));
  return [...editionRoutes, ...playWithFriends];
}

async function modsSection(): Promise<Entries> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");
  cacheTag("mods");
  const [{ slugs }, mods] = await Promise.all([gameSlugs(), listMods({ view: "card" })]);
  // A mod's status is independent of its base game's, so a published mod can hang
  // off a game that is not publicly visible. /mods drops those from the grid, so
  // they are not advertised here either.
  const eligible = mods.filter(m => slugs.has(m.baseGameSlug) && !modSourceUnavailable(m) && !m.canonicalModSlug);
  const authors = new Set(eligible.map(m => m.developerSlug).filter(slug => modAuthorsBySlug.has(slug)));
  return [
    ...[...authors].map(slug => ({
      url: `${SITE_URL}/mod-authors/${slug}`, changeFrequency: "monthly" as const, priority: 0.5,
    })),
    ...eligible.map((m) => ({
      url: `${SITE_URL}/mods/${m.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.5,
      ...lastMod(m.updatedAt),
    })),
  ];
}

async function gearSection(): Promise<Entries> {
  "use cache";
  cacheLife("hours");
  cacheTag("gear");
  const gear = await listPublishedGear();
  return [
    // Category hubs, derived from what is published: an empty category 404s.
    ...[...new Set(gear.map((g) => g.category.toLowerCase()))].map((category) => ({
      url: `${SITE_URL}${gearPagePath(category)}`,
      changeFrequency: "weekly" as const,
      priority: 0.6,
      ...lastMod(newestUpdate(gear.filter((g) => g.category.toLowerCase() === category))),
    })),
    ...gear.map((g) => ({
      url: `${SITE_URL}${gearPagePath(g.category, g.slug)}`,
      changeFrequency: "monthly" as const,
      priority: 0.5,
      ...lastMod(g.updatedAt),
    })),
  ];
}

async function developersSection(): Promise<Entries> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");
  const [{ games }, developers] = await Promise.all([gameSlugs(), listDevelopers()]);
  const datesByDeveloper = new Map<string, { updatedAt?: string }[]>();
  for (const g of games) {
    const bucket = datesByDeveloper.get(g.developerSlug) || [];
    bucket.push({ updatedAt: g.updatedAt });
    datesByDeveloper.set(g.developerSlug, bucket);
  }
  // Only developers with a published game; the page is nothing but that list.
  return developers
    .filter((d) => datesByDeveloper.has(d.slug))
    .map((d) => ({
      url: `${SITE_URL}/developers/${d.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.5,
      ...lastMod(newestUpdate(datesByDeveloper.get(d.slug) || [])),
    }));
}

const BUILDERS: Record<SitemapSection, () => Promise<Entries>> = {
  pages: pagesSection,
  games: gamesSection,
  editions: editionsSection,
  mods: modsSection,
  gear: gearSection,
  developers: developersSection,
};

/** Every eligible page in a section, including ones still held out of search. */
export function buildSitemapSection(section: SitemapSection): Promise<Entries> {
  return BUILDERS[section]();
}

/** What crawlers get: the section's eligible pages, limited to those open to search. */
export async function buildReleasedSitemapSection(section: SitemapSection): Promise<Entries> {
  return (await buildSitemapSection(section)).filter((entry) => isOpenToSearch(entry.url));
}

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const toIso = (value: string | Date | undefined) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export function renderUrlset(entries: Entries): string {
  // Renamed edition records may share a canonical path with their replacement.
  const unique = new Map<string, Entries[number]>();
  for (const entry of entries) {
    const previous = unique.get(entry.url);
    if (!previous || (toIso(entry.lastModified) ?? "") > (toIso(previous.lastModified) ?? "")) {
      unique.set(entry.url, entry);
    }
  }
  const rows = Array.from(unique.values(), (entry) => {
    const modified = toIso(entry.lastModified);
    return (
      "<url>" +
      `<loc>${escapeXml(entry.url)}</loc>` +
      (modified ? `<lastmod>${modified}</lastmod>` : "") +
      (entry.changeFrequency ? `<changefreq>${entry.changeFrequency}</changefreq>` : "") +
      (typeof entry.priority === "number" ? `<priority>${entry.priority.toFixed(1)}</priority>` : "") +
      "</url>"
    );
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.join("")}</urlset>\n`;
}
