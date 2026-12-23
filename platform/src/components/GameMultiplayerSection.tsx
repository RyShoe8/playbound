"use client";

import { useEffect, useState } from "react";
import type { FirestormRoom } from "@/lib/servers/providers/firestorm";
import Link from "next/link";
import { Swords, Users, Server, Radio, ArrowRight, Plus } from "@/components/icons";
import type { GameMultiplayerActivity } from "@/app/api/multiplayer/activity/route";

type Props = {
  gameSlug: string;
  gameTitle: string;
};

export function GameMultiplayerSection({ gameSlug, gameTitle }: Props) {
  const [activity, setActivity] = useState<GameMultiplayerActivity | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    async function loadActivity() {
      try {
        const res = await fetch(`/api/multiplayer/activity?slug=${encodeURIComponent(gameSlug)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (mounted && data.activity) {
          setActivity(data.activity);
        }
      } catch (err) {
        console.error("Failed to load game multiplayer activity:", err);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadActivity();
    return () => {
      mounted = false;
    };
  }, [gameSlug]);

  // Only show the section when there is live activity to report. A card of
  // "No live servers / 0 searching / 0 open parties" is an empty state, and
  // a loading skeleton that then vanishes is just a flash, so render nothing
  // until data arrives and shows something.
  if (loading || !activity || activity.gameSlug !== gameSlug) return null;
  const hasActivity =
    activity.serverPlayerCount > 0 ||
    activity.serversOnline > 0 ||
    activity.usersLookingCount > 0 ||
    activity.openPartyCount > 0;
  if (!hasActivity) return null;

  return (
    <div className="rounded-2xl border border-border/70 bg-gradient-to-br from-card to-secondary/30 p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
          <Swords className="size-4" />
          <span>Multiplayer Activity</span>
        </div>
        <Link
          href={`/multiplayer?game=${encodeURIComponent(gameSlug)}`}
          className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
        >
          Multiplayer Hub
          <ArrowRight className="size-3" />
        </Link>
      </div>

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Tracked Server Players */}
        <div className="rounded-xl border border-border/40 bg-secondary/40 p-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Server className="size-3.5 text-cyan-400" />
            <span>{activity.isMmo ? "Live Ecosystem" : "Tracked Servers"}</span>
          </div>
          <div className="mt-1 text-lg font-bold text-foreground">
            {activity.serverPlayerCount > 0
              ? `${activity.serverPlayerCount.toLocaleString()} server players`
              : activity.serversOnline > 0
              ? `${activity.serversOnline} servers online`
              : "No live servers"}
          </div>
        </div>

        {/* Looking to Party */}
        <div className="rounded-xl border border-border/40 bg-secondary/40 p-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Radio className="size-3.5 text-amber-400" />
            <span>Looking to Party</span>
          </div>
          <div className="mt-1 text-lg font-bold text-amber-400">
            {activity.usersLookingCount > 0
              ? `${activity.usersLookingCount} user${activity.usersLookingCount === 1 ? "" : "s"} searching`
              : "0 searching"}
          </div>
        </div>

        {/* Open Parties */}
        <div className="rounded-xl border border-border/40 bg-secondary/40 p-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Users className="size-3.5 text-primary" />
            <span>Open Parties</span>
          </div>
          <div className="mt-1 text-lg font-bold text-primary">
            {activity.openPartyCount > 0
              ? `${activity.openPartyCount} active part${activity.openPartyCount === 1 ? "y" : "ies"}`
              : "0 open parties"}
          </div>
        </div>
      </div>

      {activity.firestormRooms && <FirestormRooms rooms={activity.firestormRooms} />}

      {/* Action CTAs */}
      <div className="mt-4 pt-3 border-t border-border/40 flex flex-wrap items-center gap-2.5">
        <Link
          href={`/multiplayer?game=${encodeURIComponent(gameSlug)}`}
          className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:brightness-110"
        >
          Start or Join Party
        </Link>
        {activity.supportsDirectJoin && (
          <Link
            href={`/multiplayer?game=${encodeURIComponent(gameSlug)}`}
            className="rounded-xl border border-border bg-secondary hover:bg-secondary/80 px-4 py-2 text-xs font-bold text-foreground"
          >
            Browse Servers
          </Link>
        )}
      </div>
    </div>
  );
}

function FirestormRooms({ rooms }: { rooms: FirestormRoom[] }) {
  const [size, setSize] = useState(2);
  const [copied, setCopied] = useState("");
  const open = rooms.filter(room => room.capacity - room.players >= size);
  return (
    <details className="mt-4 rounded-xl border border-border/60 p-3">
      <summary className="cursor-pointer text-sm font-semibold">Find a Firestorm server</summary>
      <p className="my-2 text-xs text-muted-foreground">Copy a name and find it in Multiplayer. Open places can change while you join.</p>
      <label className="flex items-center gap-2 text-sm">Places needed
        <input type="number" min={1} max={48} value={size} className="w-20 rounded-lg border border-border bg-card p-2"
          onChange={e => setSize(Math.max(1, Math.min(48, Math.floor(Number(e.target.value) || 1))))} />
      </label>
      {!open.length && <p className="mt-3 text-sm">No unlocked servers have that much room right now.</p>}
      <ul className="mt-2 max-h-72 divide-y divide-border overflow-y-auto">
        {open.map((room, index) => (
          <li key={index} className="flex items-center justify-between gap-2 py-2 text-sm">
            <div className="min-w-0 break-words select-text">{room.name}
              <div className="text-xs text-muted-foreground">{room.players}/{room.capacity} players · {room.capacity - room.players} open {room.map && "· " + room.map}</div>
            </div>
            <button type="button" className="shrink-0 rounded-lg bg-secondary px-3 py-2 text-xs font-semibold" onClick={async () => {
              try { await navigator.clipboard.writeText(room.name); setCopied(room.name); }
              catch { setCopied(""); window.prompt("Copy server name", room.name); }
            }}>{copied === room.name ? "Copied" : "Copy name"}</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
