"use client";

import { DiscoveryPick } from "./DiscoveryPick";
import type { Game } from "@/lib/data/types";
import { CompatibleGameCardGrid } from "@/components/CompatibleGameCardGrid";
import { SectionHeader } from "@/components/ui/bits";
import { useFilteredGames } from "@/components/compatibility/useFilteredGames";

export function SearchGameResults({
  games,
  scope,
  playingNowBySlug = {},
}: {
  games: Game[];
  scope?: string;
  playingNowBySlug?: Record<string, number>;
}) {
  const filtered = useFilteredGames(games);

  return (
    <section className="space-y-4">
      <SectionHeader title={`Games (${filtered.length})`} />
      <DiscoveryPick games={filtered} scope={scope || "search"} playing={playingNowBySlug} />
      <CompatibleGameCardGrid games={games} playingNowBySlug={playingNowBySlug} />
    </section>
  );
}
