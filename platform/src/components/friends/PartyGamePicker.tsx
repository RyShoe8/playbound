"use client";
import { gameCountsBy, countGames } from "@/lib/catalogCounts";

import { useMemo, useRef, useState } from "react";
import { PremiumSelect } from "@/components/ui/PremiumSelect";
import { partyGameOptionLabel } from "@/lib/playTogether/partyPlatforms";

type PickerGame = { slug: string; title: string; genres?: string[]; status?: string };

/**
 * The leader's game choice: narrow by genre, type to search, scroll to browse.
 * The list opens in the page's flow so a panel with hidden overflow cannot clip it.
 */
export function PartyGamePicker({
  games,
  selectedSlug,
  selectedTitle,
  onSelect,
}: {
  games: PickerGame[];
  selectedSlug: string;
  selectedTitle: string;
  onSelect: (slug: string) => void;
}) {
  const [genre, setGenre] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState(-1);
  function resetSearch(value: string) {
    setQuery(value);
    setCursor(-1);
    if (list.current) list.current.scrollTop = 0;
    setOpen(true);
  }

  const genreCounts = useMemo(() => gameCountsBy(games, g => (g.genres || []).map(x => x.trim())), [games]);
  const genres = [...genreCounts.keys()].sort((a,b) => a.localeCompare(b));
  const visible = games.filter(
    (g) =>
      (!genre || (g.genres || []).some((x) => x.trim() === genre)) &&
      g.title.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="space-y-2">
      <label className="block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Genre</span>
        <PremiumSelect value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">All genres ({countGames(games)})</option>
          {genres.map((g) => (
            <option key={g} value={g}>{g} ({genreCounts.get(g)})</option>
          ))}
        </PremiumSelect>
      </label>
      <div onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Game</span>
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="party-game-list"
          autoComplete="off"
          value={open ? query : selectedTitle}
          placeholder={selectedTitle || "Type to search games"}
          aria-activedescendant={open && visible[cursor] ? "party-option-" + cursor : undefined}
          onFocus={() => resetSearch("")}
          onChange={(e) => resetSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.blur();
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const next = Math.min(visible.length - 1, Math.max(0, cursor + (e.key === "ArrowDown" ? 1 : -1)));
              setCursor(next);
              list.current?.children[next]?.scrollIntoView({ block: "nearest" });
            }
            const choice = visible[cursor] ?? visible[0];
            if (e.key === "Enter" && choice) {
              e.preventDefault();
              onSelect(choice.slug);
              e.currentTarget.blur();
            }
          }}
          className="h-10 w-full rounded-lg border border-border bg-secondary/50 px-3 text-sm shadow-sm"
        />
      </label>
      {open ? (
        <div ref={list} id="party-game-list" role="listbox" tabIndex={-1}
          className="mt-2 max-h-[min(16rem,40dvh)] overflow-y-scroll overscroll-contain touch-pan-y rounded-lg border border-border bg-card [scrollbar-gutter:stable]">
          {visible.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">No games match.</p> : null}
          {visible.map((g, index) => (
            <button
              key={g.slug}
              id={"party-option-" + index}
              tabIndex={-1}
              data-highlighted={index === cursor}
              type="button"
              role="option"
              aria-selected={g.slug === selectedSlug}
              // Keep focus on the combobox when choosing an option.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onSelect(g.slug); setOpen(false); (document.activeElement as HTMLElement | null)?.blur(); }}
              className="block w-full px-3 py-2 text-left text-sm hover:bg-secondary data-[highlighted=true]:bg-secondary aria-selected:font-bold"
            >
              {partyGameOptionLabel(g.title, {
                testing: g.status === "testing" || g.status === "ready",
                genres: g.genres,
                hideGenre: genre,
              })}
            </button>
          ))}
        </div>
      ) : null}
      </div>
    </div>
  );
}
