"use client";

import { useState } from "react";
import Link from "next/link";
import { Server, Users } from "lucide-react";
import { GameArt } from "@/components/GameArt";
import type { HostingMarketing } from "@/lib/dedicatedHosting/marketing";
import type { HostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import type { PublicHostingGame } from "@/lib/dedicatedHosting/publicTier";
import { serverChoiceCount } from "@/lib/dedicatedHosting/publicLineup";
import { HostingGameGrid } from "./HostingGameGrid";

type Props = {
  games: PublicHostingGame[];
  art: Record<string, HostingGameArt>;
  partyGames: HostingMarketing["partyGames"];
  boost: HostingMarketing["boost"];
  plan: string;
};

export function HostingCatalogs({ games, art, partyGames, boost, plan }: Props) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState("");
  const query = search.trim().toLowerCase();
  const matches = partyGames.filter(game => (!mode || game.origin === mode) &&
    [game.title, game.slug, ...game.editions].some(value => value.toLowerCase().includes(query)));

  return <div id="games" className="space-y-12 scroll-mt-24">
    <section id="dedicated-games" className="scroll-mt-24 space-y-5">
      <h2 className="flex items-center gap-3 text-2xl font-bold sm:text-3xl"><Server aria-hidden className="shrink-0 text-primary" />Dedicated servers · {games.length}</h2>
      <p className="max-w-3xl text-muted-foreground">{plan} has {serverChoiceCount(games)} server options across {games.length} games. Choose a game to see the versions you can run, player limits and admin controls. Your server can stay up after you log off.</p>
      <HostingGameGrid games={games} art={art} />
    </section>

    <section id="party-games" className="scroll-mt-24 space-y-5 rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/10 via-card to-card p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="flex items-center gap-3 text-2xl font-bold sm:text-3xl"><Users aria-hidden className="shrink-0 text-primary" />Party games · {partyGames.length}</h2>
        <Link href="/multiplayer?startParty=1" className="rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">Start a party</Link>
      </div>
      <p className="max-w-3xl text-muted-foreground">Every game that works with PlayBound parties is included. Invite friends for a session, even if the game has no dedicated server rental. Each player still needs access to the game where required.</p>
      {boost.enabled && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-background/70 p-4">
        <strong className="text-lg text-primary">+{boost.seats} Party Boost</strong>
        <p className="min-w-[min(100%,16rem)] flex-1 text-sm">Subscribers can bring up to {boost.seats} more players into one party at a time, even with all rental slots in use. One boost per party. Game limits and available capacity apply.</p>
      </div>}
      <div className="flex flex-wrap gap-2">
        <input aria-label="Search party games and editions" type="search" placeholder="Search party games and editions" value={search} onChange={e => setSearch(e.target.value)} className="min-w-[min(100%,16rem)] flex-1 rounded-full border border-border bg-background px-4 py-2.5 text-sm" />
        {[["","All"],["lan","Virtual LAN"],["couch","Remote couch co-op"]].map(([id,label]) =>
          <button type="button" key={id} aria-pressed={mode === id} onClick={() => setMode(id)} className="rounded-full border border-border px-4 py-2 text-sm font-semibold aria-pressed:border-primary aria-pressed:text-primary">{label}</button>)}
      </div>
      {mode && <p className="text-sm text-muted-foreground">{mode === "lan" ? "PlayBound Connect puts friends on a private network so you can use the game’s LAN menu." : "One person runs the game. Friends join from home with their controllers."}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {matches.slice(0, expanded ? matches.length : 12).map(game =>
          <Link prefetch={false} href={"/games/" + game.slug} key={game.slug} className="flex items-center gap-3 rounded-xl border border-border bg-background/70 p-2 hover:border-primary">
            <GameArt game={{ ...game, status: "published" }} showTitle={false} iconSize="sm" className="size-14 shrink-0 rounded-lg" />
            <div className="min-w-0">
              <p className="text-sm font-bold break-words">{game.title}</p>
              <p className="text-xs text-muted-foreground">{game.origin === "lan" ? "Virtual LAN" : game.origin === "couch" ? "Remote couch co-op" : "Party play"}{game.editions.length ? " · " + game.editions.join(", ") : ""}</p>
            </div>
          </Link>)}
      </div>
      {!matches.length && <p role="status">{partyGames.length ? "No party games match these filters." : "Party game list currently unavailable."}</p>}
      {matches.length > 12 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold hover:bg-secondary">{expanded ? "Show fewer party games" : "Show all " + matches.length + " party games"}</button>}
    </section>
  </div>;
}
