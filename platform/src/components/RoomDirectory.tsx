"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pageHref } from "@/lib/designPreview";
import type { DirectoryPage } from "@/lib/multiplayer/directory";

export function RoomDirectory({ partyId, onLooking }: {
  partyId?: string; onLooking?: () => void;
}) {
  const [data, setData] = useState<DirectoryPage>();
  const [cursor, setCursor] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [status, setStatus] = useState("Loading rooms…");

  useEffect(() => {
    const controller = new AbortController();
    let expiry: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch("/api/v1/discovery/rooms?cursor=" + encodeURIComponent(cursor),
          { signal: controller.signal, cache: "no-store" });
        if (response.status === 409) { setCursor(""); return; }
        if (!response.ok) throw Error();
        const page: DirectoryPage = await response.json();
        if (controller.signal.aborted) return;
        const remaining = Math.min(...page.items.map(r => Date.parse(r.expiresAt))) - Date.now();
        if (remaining <= 0) throw Error();
        setData(page);
        setStatus("");
        if (page.items.length) expiry = setTimeout(() => {
          setData(undefined);
          setStatus("These listings have expired. Refresh to see current rooms.");
        }, remaining);
      } catch {
        if (!controller.signal.aborted) setStatus("Rooms are unavailable. Try the public server browser.");
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(expiry); };
  }, [cursor, refresh]);

  function show(next = "") {
    setStatus("Loading rooms…");
    setData(undefined);
    setCursor(next);
    setRefresh(value => value + 1);
  }
  const button = "rounded-full border border-border px-4 py-2 text-sm font-bold hover:border-play";
  return <section className="space-y-4" aria-labelledby="room-directory-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold" id="room-directory-title">Public rooms</h2>
        <p className="text-sm text-muted-foreground">{partyId
          ? "Choose a destination together in your party."
          : "Check the room in its server browser before joining. Space can change."}</p>
      </div>
      <button className={button} onClick={() => show()}>Refresh</button>
    </div>
    <p role="status" className="text-sm text-muted-foreground">
      {status || (data && (!data.sources.fresh ? "Waiting for fresh listings."
        : data.total ? data.total.toLocaleString() + " recent listings" : "No open rooms listed right now."))}
      {data && (data.sources.stale + data.sources.unavailable > 0) && " Some directories are out of date or unavailable."}
    </p>
    {data && !data.total && !partyId && onLooking &&
      <button className={button} onClick={onLooking}>Find players for my games</button>}
    <ul className="grid gap-3 md:grid-cols-2">
      {data?.items.map(room => {
        const params = new URLSearchParams({section:"servers", game:room.game, roomName:room.title});
        if (room.edition) params.set("edition", room.edition);
        return <li key={room.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-play">{room.gameTitle} {room.edition && "· " + room.edition}</p>
              <h3 title={room.title} className="line-clamp-2 break-words font-bold">{room.title}</h3>
              <p className="line-clamp-2 break-words text-xs text-muted-foreground">
                {room.kind === "match" ? "Lobby match" : "Server"}{room.map && " · " + room.map}
                {room.sourceLabel && " · " + room.sourceLabel}
              </p>
            </div>
            <span className="shrink-0 text-sm tabular-nums">{room.occupied === null ? "Count unknown"
              : room.occupied + (room.capacity ? " / " + room.capacity : "") + " players"}</span>
          </div>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
            <time className="text-xs text-muted-foreground" dateTime={room.observedAt}>
              Seen at {new Date(room.observedAt).toLocaleTimeString([], {hour:"numeric", minute:"2-digit"})}
            </time>
            <Link prefetch={false} className={button}
              href={pageHref(partyId ? "/party/" + partyId : "/multiplayer?" + params)}>
              {partyId ? "Open party" : "View in browser"}
            </Link>
          </div>
        </li>;
      })}
    </ul>
    <div className="flex gap-2">
      {cursor && <button className={button} onClick={() => show()}>First rooms</button>}
      {data?.cursor && <button className={button} onClick={() => show(data.cursor)}>Next rooms</button>}
    </div>
  </section>;
}
