import { normalizeTags } from "@/lib/gamePayload";
import { countGames } from "@/lib/catalogCounts";
import {MoreMatches} from "@/components/MoreMatches";
import { StoreMatches } from "@/components/StoreMatches";
import { rankGames } from "../../../public/library-owned/gameSearch.mjs";
import {InstalledMatches} from "@/components/InstalledMatches";
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import type { Metadata } from "next";
import { FolderHeart, Search, SlidersHorizontal } from "@/components/icons";
import { searchAll, searchGames, type GameFilter } from "@/lib/catalog";
import { getDiscoveryContext } from "@/lib/access/discover";
import {
  filterCollectionsByMode,
  filterGamesByMode,
  filterGamesByPrice,
  parsePriceFilter,
} from "@/lib/access/discoveryMode";
import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import { getCatalogLiveStats, playingNowBySlug } from "@/lib/liveActivity";
import { SearchGameResults } from "@/components/SearchGameResults";
import { SearchEditionResults } from "@/components/SearchEditionResults";
import { SearchFilters } from "@/components/SearchFilters";
import { Avatar, EmptyHint, SectionHeader } from "@/components/ui/bits";

export const metadata: Metadata = {
  title: "Search",
  // Search result pages are thin and infinite — never index them.
  robots: { index: false, follow: true },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    genre?: string | string[];
    tag?: string | string[];
    platform?: string | string[];
    feature?: string | string[];
    sort?: string;
    sortDir?: string;
    price?: string;
    store?: string;
  }>;
}) {
  // Per-request by nature: live data, the signed-in viewer, or both.
  // Reads the database before it reads anything request-scoped, which
  // Cache Components will not allow during a prerender.
  await connection();
  const params = await searchParams;
  const q = (Array.isArray(params.q) ? params.q[0] : params.q ?? "").trim().slice(0, 100);

  const toArray = (v: string | string[] | undefined): string[] => {
    if (!v) return [];
    return Array.isArray(v) ? v : [v];
  };

  const genres = toArray(params.genre);
  const tags = normalizeTags(toArray(params.tag));
  const platforms = toArray(params.platform);
  const features = toArray(params.feature);
  const sort = (params.sort ?? (q ? "relevance" : "title")) as GameFilter["sort"];
  const sortDir = (params.sortDir ?? "asc") as GameFilter["sortDir"];
  const price = parsePriceFilter(params.price);

  const hasFilters =
    genres.length > 0 ||
    tags.length > 0 ||
    platforms.length > 0 ||
    features.length > 0 ||
    price !== "any";
  const hasSearch = !!q;
  const hasAny = hasSearch || hasFilters;
  const includeTesting = await viewerCanSeeTesting();

  // Run structured game filter
  const filter: GameFilter = {
    q: q || undefined,
    genres: genres.length ? genres : undefined,
    tags: tags.length ? tags : undefined,
    platforms: platforms.length ? platforms : undefined,
    features: features.length ? features : undefined,
    sort,
    sortDir,
  };

  /*
   * Both start together; sort=players is the only path that has to await the
   * stats before searching, so every other sort keeps the parallel fetch.
   */
  const ctxPromise = getDiscoveryContext();
  const related = hasSearch ? searchAll(q, { includeTesting, skipGames: true }) : Promise.resolve(null);
  const liveStatsPromise = hasAny ? getCatalogLiveStats() : Promise.resolve(null);
  let games = hasAny
    ? await searchGames(filter, {
        includeTesting,
        playingNow: sort === "players" ? playingNowBySlug((await liveStatsPromise)!) : undefined,
      })
    : ([] as Awaited<ReturnType<typeof searchGames>>);
  const [liveStats, ctx, otherResults] = await Promise.all([liveStatsPromise, ctxPromise, related]);

  games = filterGamesByMode(games, ctx.mode, ctx.tiers);
  if (ctx.mode === "ALL") {
    games = filterGamesByPrice(games, price, ctx.tiers);
  }

  const developerResults = otherResults?.developers ?? [];
  const collectionResults = filterCollectionsByMode(
    otherResults?.collections ?? [],
    ctx.mode,
    ctx.tiers
  );
  const editionResults = (otherResults?.editions ?? []).filter((hit) =>
    filterGamesByMode([hit.game], ctx.mode, ctx.tiers).length > 0
  );

  const checkStore = hasSearch && !hasFilters && ctx.mode === "ALL" &&
    q.length >= 3 && /[\p{L}\p{N}]/u.test(q) && !editionResults.length &&
    !rankGames(games, q, { titlesOnly: true }).length;
  const total =
    countGames(games) + developerResults.length + collectionResults.length + editionResults.length;

  return (
    <div className="space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-8">
      <Suspense fallback={null}>
        <SearchFilters query={q} resultCount={hasAny ? total : null} discoveryMode={ctx.mode} />
      </Suspense>

      {hasSearch && !hasFilters && (
        <Suspense key={JSON.stringify([q, params.store])} fallback={checkStore ? <p role="status" className="text-sm text-muted-foreground">Looking for matching games…</p> : null}>
          <InstalledMatches query={q} games={games} fallback={checkStore ? <StoreMatches query={q} requested={params.store === "steam"} /> : null} />
        </Suspense>
      )}
      {hasSearch&&!hasFilters&&<Suspense fallback={null}><MoreMatches query={q}/></Suspense>}
      {!hasAny && (
        <EmptyHint icon={Search}>Try searching for &ldquo;RTS&rdquo;, &ldquo;space&rdquo;, a game title, or use the filters above.</EmptyHint>
      )}

      {hasAny && total === 0 && !checkStore && (
        <EmptyHint icon={SlidersHorizontal}>
          No catalog matches. {ctx.mode === "FREE" ? "Only free games are shown. " : ctx.mode === "PAID" ? "Only paid games are shown. " : ""}
          {hasFilters ? "Try removing a filter or " : "Try a shorter title or "}browse{" "}
          <Link href="/discover" className="font-semibold text-primary hover:underline">
            Discover
          </Link>
          .
        </EmptyHint>
      )}

      {games.length > 0 && (
        <SearchGameResults
          scope={JSON.stringify([q,genres,tags,platforms,features,price,sort,sortDir])}
          games={games}
          playingNowBySlug={liveStats ? playingNowBySlug(liveStats) : {}}
        />
      )}

      {editionResults.length > 0 && <SearchEditionResults hits={editionResults} />}

      {developerResults.length > 0 && (
        <section>
          <SectionHeader title={`Developers (${developerResults.length})`} />
          <div className="pb-card-grid search-card-grid">
            {developerResults.map((d) => (
              <Link
                key={d.slug}
                href={`/developers/${d.slug}`}
                className="new-game-card flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/40"
              >
                <div
                  className="new-card-art flex w-full shrink-0 items-center justify-center"
                  style={{ background: `linear-gradient(135deg, hsl(${d.artHue} 55% 28%), hsl(${d.artHue} 65% 16%))` }}
                >
                  <Avatar name={d.name} hue={d.artHue} size="xl" />
                </div>
                <div className="flex-1 border-t border-border/70 bg-card/90 px-2.5 py-2">
                  <h3 className="new-card-title">{d.name}</h3>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{d.tagline}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {collectionResults.length > 0 && (
        <section>
          <SectionHeader title={`Collections (${collectionResults.length})`} />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {collectionResults.map((c) => (
              <Link
                key={c.slug}
                href={`/collections/${c.slug}`}
                className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <p className="flex items-center gap-1.5 font-bold">
                  <FolderHeart className="size-3.5 text-primary" /> {c.title}
                </p>
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{c.description}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
