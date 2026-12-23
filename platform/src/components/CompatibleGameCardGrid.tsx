"use client";

import type { Game } from "@/lib/data/types";
import type { HomeCardGame } from "@/lib/discoverListing";

type CardGame = Game | HomeCardGame;
import { GameCard } from "@/components/GameCard";
import {
  CompatibleGamesFade,
  useFilteredGames,
  useHydratedDevice,
} from "@/components/compatibility/useFilteredGames";
import { cn } from "@/lib/utils";
import { useProgressiveList } from "@/hooks/useProgressiveList";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";

export function CompatibleGameCardGrid({
  games,
  className,
  soft = false,
  playingNowBySlug = {},
}: {
  games: CardGame[];
  className?: string;
  soft?: boolean;
  playingNowBySlug?: Record<string, number>;
}) {
  const filtered = useFilteredGames(games, soft ? { soft: true, limit: games.length } : undefined);
  const animKey = `${filtered.map((g) => g.slug).join(",")}|${filtered.length}`;
  const { visible, sentinel } = useProgressiveList(filtered, { resetKey: animKey });

  if (filtered.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No compatible games match. Switch to All Games to browse the full catalog.
      </p>
    );
  }

  return (
    <CompatibleGamesFade animKey={animKey}>
      <div
        className={cn(
          "grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
          className
        )}
      >
        {visible.map((g, i) => (
          <div
            key={g.slug}
            className="cv-card opacity-0 animate-[fadeIn_0.35s_ease_forwards]"
            style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
          >
            <GameCard
              game={g}
              className="w-full sm:w-full"
              playingNow={playingNowBySlug[g.slug] ?? 0}
            />
          </div>
        ))}
      </div>
      {sentinel}
    </CompatibleGamesFade>
  );
}

// The device provider can switch OS before this streamed boundary hydrates.
// Preserve the server ranking for its first render, then apply the local preference.
export function CompatibleMoreLikeThis({
  games,
  playingNowBySlug = {},
}: {
  /** `reason` is what the game shares with the one being viewed. */
  games: (CardGame & { reason?: string })[];
  playingNowBySlug?: Record<string, number>;
}) {
  const hydrated = useHydratedDevice();
  const { mode } = useCompatibilityFilter();
  const filtered = useFilteredGames(games, { soft: mode === "compatible", limit: 6, ratio: 0.9 });
  const ordered = hydrated ? filtered : games.slice(0, 6);
  if (!ordered.length) return null;
  return (
    <CompatibleGamesFade animKey={ordered.map((g) => g.slug).join(",")}>
      <div className="no-scrollbar -mx-1 flex snap-x gap-4 overflow-x-auto px-1 pt-1 pb-2">
        {ordered.map((g, i) => (
          <div
            key={g.slug}
            className="flex shrink-0 snap-start flex-col opacity-0 animate-[fadeIn_0.35s_ease_forwards]"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <div className="flex-1"><GameCard game={g} playingNow={playingNowBySlug[g.slug] ?? 0} /></div>
            {g.reason && <p className="mt-2 w-0 min-w-full truncate px-1 text-xs font-semibold text-muted-foreground">{g.reason}</p>}
          </div>
        ))}
      </div>
    </CompatibleGamesFade>
  );
}
