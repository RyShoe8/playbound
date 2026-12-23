"use client";
import { countGames } from "@/lib/catalogCounts";

import { useMemo, useState } from "react";
import { hostingChoices } from "@/lib/dedicatedHosting/publicLineup";
import { Search } from "@/components/icons";
import { HostingGameTile } from "@/components/hosting/HostingGameTile";
import type { HostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import type { PublicHostingGame } from "@/lib/dedicatedHosting/publicTier";

/**
 * Every hostable game, searchable, instead of the old top-ten list.
 * Filters are plain toggles so the grid stays one tap from what someone wants.
 */
export function HostingGameGrid({ games, art, slots }: { slots: number; games: PublicHostingGame[]; art: Record<string, HostingGameArt> }) {

  const [query, setQuery] = useState("");
  const [withEditions, setWithEditions] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games.filter((g) =>
      (!q || g.title.toLowerCase().includes(q) || [g.gameSlug, ...hostingChoices(g), ...g.editions].some((e) => e.toLowerCase().replace(/-/g, " ").includes(q))) &&
      (!withEditions || hostingChoices(g).length > 1)
    );
  }, [games, query, withEditions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[min(100%,15rem)] flex-1">
          <span className="sr-only">Search hostable games</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${countGames(games)} games`}
            className="w-full rounded-full border border-border bg-background py-2.5 pr-4 pl-9 text-sm"
          />
        </label>
        <button
          type="button"
          aria-pressed={withEditions}
          onClick={() => setWithEditions((v) => !v)}
          className={`rounded-full border px-4 py-2 text-sm font-semibold ${withEditions ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/40"}`}
        >
          Multiple server options
        </button>
      </div>
      {shown.length ? (
        <div className="grid max-h-[65vh] gap-3 overflow-y-auto p-1 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((game) => <HostingGameTile compact slots={slots} key={game.gameSlug} game={game} art={art[game.gameSlug]} />)}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No matches in this selection. Try All packages or clear your search. <a href="#party-games" className="text-primary underline">Browse party games</a>
        </p>
      )}

    </div>
  );
}
