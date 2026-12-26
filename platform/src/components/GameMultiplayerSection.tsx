"use client";

import { usePartyStore } from "@/stores/partyStore";
import { RoomWatch } from "./RoomWatch";
import { useEffect, useState } from "react";
import type { FirestormRoom } from "@/lib/servers/providers/firestorm";
import Link from "next/link";
import { ArrowRight, Gamepad2, Server, Swords, Users } from "@/components/icons";
import type { GameMultiplayerActivity } from "@/app/api/multiplayer/activity/route";

type Props = {
  gameSlug: string;
  roomOffers?: boolean; compact?:boolean;
};

export function GameMultiplayerSection({ gameSlug, roomOffers, compact }: Props) {
  const { activeParty } = usePartyStore();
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

  if (loading || !activity || activity.gameSlug !== gameSlug) return null;
  const hasActivity =
    activity.serverPlayerCount > 0 ||
    activity.serversOnline > 0 ||
    activity.usersLookingCount > 0 ||
    activity.openPartyCount > 0;
  if (!hasActivity && !(roomOffers && (activity.supportsDirectJoin || activity.supportsParty))) return null;

  const { serverPlayerCount: players, serversOnline: servers, usersLookingCount: looking, openPartyCount: parties } = activity;
  if(compact)return <div className="pb-activity">
    <span>{players.toLocaleString()} playing on {servers} {servers===1?"server":"servers"}</span>
    {looking>0&&<span>{looking} looking to party</span>}
    {roomOffers && activity.supportsDirectJoin && <RoomWatch key={gameSlug} game={gameSlug} title={activity.gameTitle}/>}
    {activity.firestormRooms && <FirestormRooms rooms={activity.firestormRooms} />}
  </div>;
  const hub = "/multiplayer";
  const game = encodeURIComponent(gameSlug);
  const rows = [
    {
      Icon: Server,
      label: activity.isMmo ? "Live Ecosystem" : "Tracked Servers",
      value: players > 0
        ? `${players.toLocaleString()} server player${players === 1 ? "" : "s"}`
        : servers > 0 ? `${servers} server${servers === 1 ? "" : "s"} online` : "No live servers",
    },
    { Icon: Users, label: "Looking to Party", value: `${looking} searching` },
    { Icon: Gamepad2, label: "Open Parties", value: `${parties} open part${parties === 1 ? "y" : "ies"}` },
  ];

  return (
    <section className="game-panel game-activity" aria-labelledby="multiplayer-activity">
      <div className="game-panel-head">
        <Swords aria-hidden />
        <h2 id="multiplayer-activity">Multiplayer Activity</h2>
        <Link href={hub}>Multiplayer Hub <ArrowRight aria-hidden /></Link>
      </div>
      {hasActivity ? <ul className="game-perks">
        {rows.map(({ Icon, label, value }) => (
          <li key={label}>
            <Icon aria-hidden />
            <div>
              <p>{label}</p>
              <strong>{value}</strong>
            </div>
          </li>
        ))}
      </ul> : <p>No recent activity to show. You can still find people to play with.</p>}
      {roomOffers && activity.supportsDirectJoin && <RoomWatch key={gameSlug} game={gameSlug} title={activity.gameTitle}/>}

      {activity.firestormRooms && <FirestormRooms rooms={activity.firestormRooms} />}

      <div className="game-links">
        {activeParty ? <Link href={"/party/"+activeParty.id} className="game-tool game-tool-main">Open party</Link> : <>
          {activity.supportsDirectJoin && <Link href={hub+"?section=servers&game="+game} className="game-tool game-tool-main">Browse servers</Link>}
          {roomOffers && <Link href={hub+"?freeNow="+game} className="game-tool">Free now</Link>}
          {activity.supportsParty && <Link href={hub+"?section=parties&startParty=1&partyGame="+game} className="game-tool">Start a party</Link>}
          {parties>0 && <Link href={hub+"?section=parties"} className="game-tool">Open parties</Link>}
        </>}
      </div>
    </section>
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
