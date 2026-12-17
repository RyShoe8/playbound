"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { HostingGameTile } from "@/components/hosting/HostingGameTile";
import type { HostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import type { PublicHostingGame } from "@/lib/dedicatedHosting/publicTier";

/**
 * Every hostable game, searchable, instead of the old top-ten list.
 * Filters are plain toggles so the grid stays one tap from what someone wants.
 */
export function HostingGameGrid({ games, art }: { games: PublicHostingGame[]; art: Record<string, HostingGameArt> }) {
  const [query, setQuery] = useState("");
  const [withEditions, setWithEditions] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games.filter((g) =>
      (!q || g.title.toLowerCase().includes(q) || g.editions.some((e) => e.replace(/-/g, " ").includes(q))) &&
      (!withEditions || g.editions.length > 0)
    );
  }, [games, query, withEditions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-60 flex-1">
          <span className="sr-only">Search hostable games</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${games.length} games`}
            className="w-full rounded-full border border-border bg-background py-2.5 pr-4 pl-9 text-sm"
          />
        </label>
        <button
          type="button"
          aria-pressed={withEditions}
          onClick={() => setWithEditions((v) => !v)}
          className={`rounded-full border px-4 py-2 text-sm font-semibold ${withEditions ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/40"}`}
        >
          Has extra editions
        </button>
      </div>
      {shown.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((game) => <HostingGameTile key={game.gameSlug} game={game} art={art[game.gameSlug]} />)}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No hostable game matches “{query}”. Parties still work for every multiplayer game in the catalog.
        </p>
      )}
    </div>
  );
}
