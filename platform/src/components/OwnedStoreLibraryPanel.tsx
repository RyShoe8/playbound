"use client";
import { useEffect, useRef } from "react";

export function OwnedStoreLibraryPanel() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    async function start() {
      const moduleUrl = "/library-owned/owned.mjs";
      const { mountOwned } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ moduleUrl);
      if (!active || !ref.current) return;
      await mountOwned(ref.current, async (body?: unknown) => {
        const res = await fetch("/api/library/owned", body ? { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(body) } : { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load your games.");
        return data;
      }, (url: string) => { window.location.href = url; });
    }
    start().catch(() => { if (active && ref.current) ref.current.textContent = "Could not load store libraries. Refresh to try again."; });
    return () => { active = false; };
  }, []);
  return <><link rel="stylesheet" href="/library-owned/owned.css"/><div ref={ref} className="pb-owned" aria-label="Owned store games">Loading owned games…</div></>;
}
