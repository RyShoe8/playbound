"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Snapshot = { preview?: boolean; count: number; signedIn: boolean; until: number | null };

export function GameCheckin({ slug, internal = false }: { slug: string; internal?: boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async (action?: "start" | "stop") => {
    const request = ++generation.current;
    if (action) setBusy(true);
    try {
      const result = await fetch("/api/games/" + encodeURIComponent(slug) + "/checkin" + (internal ? "?scope=admin" : ""), action ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
      } : { cache: "no-store" });
      if (!result.ok) throw new Error();
      const data: Snapshot = await result.json();
      if (generation.current === request) {
        setSnapshot(data);
        setError(false);
      }
    } catch {
      if (generation.current === request) setError(true);
    } finally {
      if (generation.current === request) setBusy(false);
    }
  }, [slug, internal]);

  useEffect(() => {
    if (busy) return;
    const update = () => { if (!document.hidden) void refresh(); };
    update();
    const timer = setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh, busy]);

  if (!snapshot) return null;
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="font-semibold">{internal ? "Admin play session" : snapshot.preview ? "Private playtest check-ins" : "Playing outside PlayBound?"}</h2>
      <p aria-live="polite" className="mt-1 text-sm text-muted-foreground">
        {error ? "Couldn’t refresh check-ins. Try again." :
          snapshot.count + (snapshot.count === 1 ? " player" : " players") + " checked in over the last 15 minutes."}
      </p>
      {snapshot.signedIn ? <>
        <p className="mt-2 text-xs text-muted-foreground">
          {snapshot.until ? "Your check-in ends at " + new Date(snapshot.until).toLocaleTimeString([], {hour:"numeric", minute:"2-digit"}) + "." :
            internal ? "Check in only while playing. Only admins see this total. Your check-in expires after 15 minutes and replaces your previous admin session." :
            snapshot.preview ? "Only testers and admins see this total. Your check-in lasts 15 minutes and replaces your other preview check-in." :
            "Add yourself to the count for 15 minutes. Only the total is public. This replaces any other game check-in."}
        </p>
        <button type="button" disabled={busy} onClick={() => void refresh(snapshot.until ? "stop" : "start")}
          className="mt-3 min-h-11 w-full rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {busy ? "Updating…" : snapshot.until ? "End check-in" : "I’m playing now"}
        </button>
      </> : <p className="mt-2 text-xs text-muted-foreground">Sign in to check in while you play.</p>}
    </section>
  );
}
