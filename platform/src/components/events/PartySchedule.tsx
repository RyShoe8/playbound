"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import type { PartySchedule as Schedule, ScheduledParty } from "@/lib/events/partySchedule";
import { EventLocalWhen } from "@/components/LocalTime";

export function PartySchedule() {
  const { data, status } = useSession();
  return <ScheduleList key={data?.user?.id || status} />;
}

function ScheduleList() {
  const [items, setItems] = useState<ScheduledParty[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [query, setQuery] = useState({ after: "" });
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/events/scheduled?after=" + encodeURIComponent(query.after),
          { signal: request.signal, cache: "no-store" });
        if (!response.ok) throw Error();
        const page: Schedule = await response.json();
        if (request.signal.aborted) return;
        setItems(previous => {
          const rows = new Map((query.after ? previous : []).map(item => [item.id, item]));
          for (const event of page.events) rows.set(event.id, event);
          return [...rows.values()];
        });
        setNext(page.next);
        setNow(Date.now());
        setStatus("ready");
      } catch {
        if (!request.signal.aborted) setStatus("failed");
      }
    }
    void load();
    return () => request.abort();
  }, [query]);

  function request(after = "") {
    setStatus("loading");
    setQuery({ after });
  }

  const visible = items.filter(event => Date.parse(event.endsAt) > now);
  return <section aria-label="Scheduled parties" className="new-panel new-pad space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Scheduled parties</h2>
      <div className="new-actions">
        <Link className="new-button" href="/events">All events</Link>
        <Link className="new-button primary" href="/friends?section=schedule">Find a time</Link>
      </div>
    </div>
    {[true, false].map(mine => {
      const rows = visible.filter(event => event.mine === mine);
      if (!rows.length) return null;
      return <div key={String(mine)}>
        <h3 className="new-eyebrow">{mine ? "Your plans" : "Public parties"}</h3>
        {rows.map(event => {
          const minutes = Math.ceil((Date.parse(event.startsAt) - now) / 60_000);
          return <Link href={"/events/" + event.id} key={event.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4 hover:text-primary">
            <strong className="break-words">{event.title}</strong>
            {(event.live || minutes <= 15) && <span className="font-semibold text-primary">
              {event.live || minutes <= 0 ? "Live now" : "Starts in " + minutes + " min"}
            </span>}
            <EventLocalWhen startsAt={event.startsAt} endsAt={event.endsAt}/>
          </Link>;
        })}
      </div>;
    })}
    {status === "failed" ? <p role="alert">Couldn’t load parties. <button className="new-button" onClick={() => request(query.after)}>Retry</button></p> :
      status === "loading" ? <p role="status">Checking the schedule…</p> :
      <div className="flex flex-wrap items-center gap-3">
        {!visible.length && <p role="status">{next ? "No matching parties on this page." : "No upcoming parties. Find a time that works for your friends."}</p>}
        {next && <button className="new-button" onClick={() => request(next)}>Show more parties</button>}
        <button className="new-button" onClick={() => request()}>Refresh</button>
      </div>}
  </section>;
}
