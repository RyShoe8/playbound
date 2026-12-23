"use client";

import type { Game } from "@/lib/data/types";
import { isAlternateEdition, type Edition } from "@/lib/editionTypes";
import { EditionCard } from "./EditionCard";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import {
  isEditionCompatible,
  sortEditionsByCompatibility,
} from "@/lib/compatibility/compatibility";

/**
 * The editions of one game, on its Overview and Editions tabs.
 *
 * The base game is never listed, and a game with nothing else shows no section.
 * Editions for other devices are listed last and say so rather than being
 * hidden, so the list always matches the count on the tab.
 */
export function EditionsSection({
  game,
  editions,
  playingNowBySlug,
}: {
  game: Game;
  editions: Edition[];
  playingNowBySlug?: Record<string, number>;
}) {
  const { device } = useCompatibilityFilter();
  const listed = sortEditionsByCompatibility(editions.filter(isAlternateEdition), game, device.type);
  if (listed.length === 0) return null;

  return (
    <section id="editions" className="game-panel">
      <h2>Editions</h2>
      <p>
        {listed.length === 1 ? "One edition" : `${listed.length} editions`} of {game.title}. Open{" "}
        {listed.length === 1 ? "it" : "one"} to see what it changes and how to install it.
      </p>
      <ul className="edition-list">
        {listed.map((edition) => (
          <li key={edition.id}>
            <EditionCard
              game={game}
              edition={edition}
              playingNow={playingNowBySlug?.[edition.slug]}
              otherDevice={!isEditionCompatible(edition, game, device.type)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
