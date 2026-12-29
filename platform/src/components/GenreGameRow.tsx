"use client";
import { countGames } from "@/lib/catalogCounts";

import { CatalogShelf } from "./catalog/CatalogShelf";
import type { DiscoverListingGame } from "@/lib/discoverListing";
import { GameCard } from "@/components/GameCard";
import { cn } from "@/lib/utils";

interface GenreGameRowProps {
  genre: string;
  games: DiscoverListingGame[];
  layout?: "carousel" | "grid";
  playingNowBySlug?: Record<string, number>;
  hideLibraryBadge?: boolean;
  className?: string;
}

export function GenreGameRow({
  genre,
  games,
  layout = "carousel",
  playingNowBySlug = {},
  hideLibraryBadge,
  className,
}: GenreGameRowProps) {
  if (!games.length) return null;
  const heading = (
    <div className="flex items-center gap-2.5">
      <h2 className="text-xl font-bold tracking-tight text-foreground">{genre}</h2>
      <span className="inline-flex items-center rounded-full bg-secondary/80 px-2 py-0.5 text-xs font-semibold text-muted-foreground border border-border/40 tabular-nums">
        {countGames(games)}
      </span>
    </div>
  );
  const cards = games.map(game => {
    const card = <GameCard hideLibraryBadge={hideLibraryBadge} key={game.slug} game={game} playingNow={playingNowBySlug[game.slug] ?? 0} />;
    return layout === "grid" ? card : (
      <div key={game.slug} className="genre-game-slide flex h-full shrink-0 snap-start">{card}</div>
    );
  });

  return (
    <section
      id={`genre-${genre.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
      className={cn("genre-game-row min-w-0 space-y-3.5", className)}
    >
      {layout === "grid" ? (
        <>
          {heading}
          <div className="pb-card-grid genre-game-grid">{cards}</div>
        </>
      ) : (
        <CatalogShelf
          label={genre + " games"}
          heading={heading}
          trackClassName="genre-game-carousel -mx-1 flex snap-x snap-mandatory items-stretch gap-4 overflow-x-auto px-1 pt-1 pb-2"
        >
          {cards}
        </CatalogShelf>
      )}
    </section>
  );
}
