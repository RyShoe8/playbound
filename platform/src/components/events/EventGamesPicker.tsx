"use client";
import { useState } from "react";
import { X } from "@/components/icons";
import { PremiumSelect } from "@/components/ui/PremiumSelect";
import type { EventOption } from "@/lib/events/hosting";
import { MAX_ADDITIONAL_GAMES, type EventGame } from "@/lib/events/types";

const keyOf = (game: EventGame) => game.gameSlug + ":" + (game.editionSlug || "base");

/** The other games and editions a tournament or campaign uses. */
export function EventGamesPicker({
  choices,
  gameOptions,
  games,
  change,
}: {
  choices?: EventOption[];
  gameOptions: { slug: string; title: string }[];
  games: EventGame[];
  change: (games: EventGame[]) => void;
}) {
  const [q, search] = useState("");
  const options = choices
    ? choices.map((c) => ({ gameSlug: c.slug, editionSlug: c.editionSlug, label: c.title + (c.editionSlug ? " / " + c.name : "") }))
    : gameOptions.map((g) => ({ gameSlug: g.slug, editionSlug: null, label: g.title }));
  const chosen = new Set(games.map(keyOf));
  const label = (game: EventGame) => options.find((option) => keyOf(option) === keyOf(game))?.label || game.gameSlug;
  return (
    <fieldset className="grid gap-2 rounded-xl border border-border p-3 text-sm">
      <legend className="px-1 font-semibold">
        More games <span className="font-normal text-muted-foreground">(optional)</span>
      </legend>
      {games.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {games.map((game) => (
            <li key={keyOf(game)} className="flex items-center gap-1 rounded-full bg-secondary px-3 py-1">
              {label(game)}
              <button type="button" aria-label={"Remove " + label(game)} onClick={() => change(games.filter((other) => other !== game))}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {games.length < MAX_ADDITIONAL_GAMES && (
        <>
          <input
            className="rounded-lg border border-border bg-background px-3 py-2"
            placeholder="Search more games or editions"
            aria-label="Search more games or editions"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <PremiumSelect
            aria-label="Add a game"
            className="w-full"
            value=""
            onChange={(e) => {
              const option = options.find((row) => keyOf(row) === e.target.value);
              if (option) change([...games, { gameSlug: option.gameSlug, editionSlug: option.editionSlug }]);
            }}
          >
            <option value="">Add a game</option>
            {options
              .filter((option) => !chosen.has(keyOf(option)) && option.label.toLowerCase().includes(q.toLowerCase()))
              .map((option) => (
                <option key={keyOf(option)} value={keyOf(option)}>
                  {option.label}
                </option>
              ))}
          </PremiumSelect>
        </>
      )}
    </fieldset>
  );
}
