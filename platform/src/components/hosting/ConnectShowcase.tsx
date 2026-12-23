"use client";
import { countGames } from "@/lib/catalogCounts";

import Link from "next/link";
import { useState } from "react";
import { GameArt } from "@/components/GameArt";
import type { ConnectGame, OnlineOrigin } from "@/lib/dedicatedHosting/marketing";

const ORIGIN_TEXT: Record<OnlineOrigin, string> = {
  lan: "LAN-only game",
  couch: "Couch co-op game",
};

/**
 * Games that never had online play and have it through PlayBound Connect,
 * each with an honest before/after badge. Shows a first row and expands.
 */
export function ConnectShowcase({ games }: { games: ConnectGame[] }) {
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<OnlineOrigin | "all">("all");
  const filtered = origin === "all" ? games : games.filter((g) => g.origin === origin);
  const shown = open ? filtered : filtered.slice(0, 10);
  const count = (o: OnlineOrigin) => countGames(games.filter((g) => g.origin === o));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by how the game played before">
        {([["all", `All ${countGames(games)}`], ["lan", `${ORIGIN_TEXT.lan} · ${count("lan")}`], ["couch", `${ORIGIN_TEXT.couch} · ${count("couch")}`]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={origin === key}
            onClick={() => setOrigin(key)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${origin === key ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/40"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {shown.map((g) => (
          <Link key={g.slug} href={`/games/${g.slug}`} className="group overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/50">
            <GameArt game={{ art: g.art, coverImage: g.coverImage, title: g.title, status: "published" }} showTitle={false} iconSize="sm" className="aspect-[16/10] w-full" />
            <div className="space-y-1 p-3">
              <p className="line-clamp-1 text-sm font-semibold group-hover:text-primary">{g.title}</p>
              <p className="text-[11px] text-muted-foreground">{ORIGIN_TEXT[g.origin]}</p>
              <p className="text-[11px] font-semibold text-emerald-500">Online with PlayBound</p>
            </div>
          </Link>
        ))}
      </div>
      {filtered.length > 10 ? (
        <button type="button" onClick={() => setOpen((v) => !v)} className="text-sm font-semibold text-primary hover:underline">
          {open ? "Show fewer" : `Show all ${filtered.length}`}
        </button>
      ) : null}
    </div>
  );
}
