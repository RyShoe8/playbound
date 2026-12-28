"use client";
import { countGames } from "@/lib/catalogCounts";

import { useEffect, useState } from "react";
import Image from "next/image";
import { CrewMark } from "./CrewMark";
import Link from "next/link";
import { GameArt } from "@/components/GameArt";
import { NavIcon } from "@/components/shell/NavIcon";
import type { HostingMarketing } from "@/lib/dedicatedHosting/marketing";
import type { HostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import type { PublicHostingGame } from "@/lib/dedicatedHosting/publicTier";
import { usePackage } from "./PackageScope";
import { forPackage, lineupCounts } from "@/lib/dedicatedHosting/publicLineup";
import { HostingGameGrid } from "./HostingGameGrid";

type Props = {
  games: PublicHostingGame[];
  art: Record<string, HostingGameArt>;
  partyGames: HostingMarketing["partyGames"];
  boost: HostingMarketing["boost"];
  plan: string;
  packages: { slots: number; priceCents: number }[];
};

export function HostingCatalogs({ games: lineup, art, partyGames, boost, plan, packages }: Props) {
  const { slots, select } = usePackage();
  const games = forPackage(lineup, slots);
  const {gameCount,serverChoiceCount} = lineupCounts(games);
  const [search, setSearch] = useState("");

  const [mode, setMode] = useState("");
  const [list, setList] = useState<"dedicated-games" | "party-games">("dedicated-games");
  // Links elsewhere point straight at one list. Open it, then bring it into view.
  useEffect(() => {
    function follow() {
      const id = location.hash.slice(1);
      if (id !== "dedicated-games" && id !== "party-games") return;
      setList(id);
      requestAnimationFrame(() => document.getElementById("games")?.scrollIntoView({ block: "start", behavior: "instant" }));
    }
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const query = search.trim().toLowerCase();
  const matches = partyGames.filter(game => (!mode || game.origin === mode) &&
    [game.title, game.slug, ...game.editions].some(value => value.toLowerCase().includes(query)));

  return <div id="games" className="space-y-5 scroll-mt-24">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 className="text-2xl font-bold sm:text-3xl">What you can play</h2>
      <div role="group" aria-label="Game lists" className="flex flex-wrap gap-2">
        {([["dedicated-games", "servers", "Dedicated games", gameCount], ["party-games", "friends", "Party games", countGames(partyGames)]] as const).map(([id, icon, label, count]) =>
          <button key={id} type="button" aria-pressed={list === id} aria-controls={id} onClick={() => setList(id)}
            className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary/10">
            <NavIcon name={icon} size={20} />{label} · {count}
          </button>)}
      </div>
    </div>
    <section id="dedicated-games" hidden={list !== "dedicated-games"} className="scroll-mt-24 space-y-5">
      <h3 className="text-xl font-bold">Dedicated servers · {gameCount}</h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter dedicated games by package">
        {[{slots:0,priceCents:0}, ...packages].map(pkg => <button type="button" key={pkg.slots} aria-pressed={slots === pkg.slots} onClick={()=>select(pkg.slots)}
          className="rounded-xl border border-border bg-card px-4 py-2 text-left text-sm font-semibold hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary">
          {pkg.slots ? pkg.slots+" slots" : "All packages"}
          <span className="block text-xs font-normal text-muted-foreground">{pkg.slots ? "$"+(pkg.priceCents/100).toFixed(2)+"/mo · " : ""}{lineupCounts(forPackage(lineup,pkg.slots)).gameCount} games</span>
        </button>)}
      </div>
      <p aria-live="polite" className="max-w-3xl text-muted-foreground">{plan}{slots ? " · "+slots+" slots" : ""} has {serverChoiceCount} server options across {gameCount} games. Choose a game to see the versions you can run, player limits and admin controls. Your server can stay up after you log off.</p>
      <HostingGameGrid games={games} art={art} slots={slots} />
      <a href="#plans" className="inline-block font-semibold text-primary hover:underline">{slots ? "Choose "+slots+" slots" : "Compare prices"} →</a>
    </section>

    <section id="party-games" hidden={list !== "party-games"} className="scroll-mt-24 space-y-5 rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/10 via-card to-card p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h3 className="text-xl font-bold">Party games · {countGames(partyGames)}</h3>
        <Link href="/multiplayer?startParty=1" className="rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">Start a party</Link>
      </div>
      <p className="max-w-3xl text-muted-foreground">Every dedicated server game is a party game. You can also play together through virtual LAN, remote couch co-op and the game’s own online modes. Each player still needs access to the game where required.</p>
      {boost.enabled && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-background/70 p-4">
        <div className="min-w-[min(100%,16rem)] flex-1 p-2"><h4 className="flex items-center gap-2 text-xl font-bold text-primary"><CrewMark className="size-9" />Bring your Crew</h4>
          <p className="mt-2">When the party fills up, Crew gives your friends up to {boost.seats} extra slots from the shared community pool.</p>
          <p className="mt-2 text-sm text-muted-foreground">You and your Arena admins share Crew across one party at a time. Game limits and available community slots apply.</p></div>
        <Image width={1349} height={765} src="/hosting-party.png" alt="Three friends getting ready for Xonotic with Crew available in the PlayBound party lobby" loading="lazy" className="w-full rounded-xl md:w-1/2"/>
      </div>}
      <div className="flex flex-wrap gap-2">
        <input aria-label="Search party games and editions" type="search" placeholder="Search party games and editions" value={search} onChange={e => setSearch(e.target.value)} className="min-w-[min(100%,16rem)] flex-1 rounded-full border border-border bg-background px-4 py-2.5 text-sm" />
        {[["","All"],["lan","Virtual LAN"],["couch","Remote couch co-op"]].map(([id,label]) =>
          <button type="button" key={id} aria-pressed={mode === id} onClick={() => setMode(id)} className="rounded-full border border-border px-4 py-2 text-sm font-semibold aria-pressed:border-primary aria-pressed:text-primary">{label}</button>)}
      </div>
      {mode && <p className="text-sm text-muted-foreground">{mode === "lan" ? "PlayBound Connect puts friends on a private network so you can use the game’s LAN menu." : "One person runs the game. Friends join from home with their controllers."}</p>}
      <div className="grid max-h-[65vh] gap-3 overflow-y-auto p-1 sm:grid-cols-2 xl:grid-cols-3">
        {matches.map(game =>
          <Link prefetch={false} href={(game.hostingOnly ? "/hosting/" : "/games/") + game.slug} key={game.slug} className="flex items-center gap-3 rounded-xl border border-border bg-background/70 p-2 hover:border-primary">
            <GameArt game={{ ...game, status: "published" }} showTitle={false} iconSize="sm" className="size-14 shrink-0 rounded-lg" />
            <div className="min-w-0">
              <p className="text-sm font-bold break-words">{game.title}</p>
              <p className="text-xs text-muted-foreground">{game.origin === "lan" ? "Virtual LAN" : game.origin === "couch" ? "Remote couch co-op" : "Party play"}{game.editions.length ? " · " + game.editions.join(", ") : ""}</p>
            </div>
          </Link>)}
      </div>
      {!matches.length && <p role="status">{partyGames.length ? "No party games match these filters." : "Party game list currently unavailable."}</p>}

    </section>
  </div>;
}
