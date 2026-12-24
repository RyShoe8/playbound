"use client";

import { useState } from "react";

export function BaseGamePicker({ games, value, onChange }: {
  games: { slug: string; title: string }[];
  value: string;
  onChange: (slug: string) => void;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matches = games.filter(game => (game.title + " " + game.slug).toLowerCase().includes(query));
  const field = "mt-1 block h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm font-normal text-foreground focus:border-ring";
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="min-w-0 text-xs font-semibold text-muted-foreground">Find a base game
        <input type="search" value={search} placeholder="Filter by title or slug" className={field}
          onChange={e => { setSearch(e.target.value); onChange(""); }} />
      </label>
      <label className="min-w-0 text-xs font-semibold text-muted-foreground">Base game
        <select required value={value} className={field} onChange={e => onChange(e.target.value)}>
          <option value="">{matches.length ? "Choose a published game" : "No matching games"}</option>
          {matches.map(g => <option key={g.slug} value={g.slug}>{g.title} ({g.slug})</option>)}
        </select>
      </label>
    </div>
  );
}
