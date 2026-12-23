"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, X } from "@/components/icons";

/**
 * Import controls for store libraries. The owned games themselves are cards in
 * the Library grid, so this only opens from a header button on the Owned page.
 */
export function OwnedStoreImportButton() {
  const [open, setOpen] = useState(false);
  const changed = useRef(false);
  const router = useRouter();
  const close = () => {
    setOpen(false);
    if (changed.current) { changed.current = false; router.refresh(); }
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center rounded-full border border-border px-4 py-2 text-sm font-bold">
        <Download className="mr-2 size-4" /> Connected accounts
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Connected accounts"
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[10vh]"
          onClick={event => { if (event.target === event.currentTarget) close(); }}
          onKeyDown={event => { if (event.key === "Escape") close(); }}>
          <div className="relative w-full max-w-xl rounded-xl border border-border bg-card p-4 shadow-xl">
            <button type="button" aria-label="Close" onClick={close} className="absolute right-3 top-3 rounded-full p-1 hover:bg-muted">
              <X className="size-4" />
            </button>
            <OwnedStoreImportPanel onChange={() => { changed.current = true; }} />
          </div>
        </div>
      )}
    </>
  );
}

function OwnedStoreImportPanel({ onChange }: { onChange: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });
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
      }, (url: string) => { window.location.href = url; }, undefined, { importOnly: true, onChange: () => onChangeRef.current() });
    }
    start().catch(() => { if (active && ref.current) ref.current.textContent = "Could not load store libraries. Refresh to try again."; });
    return () => { active = false; };
  }, []);
  return <><div className="mb-4 space-y-2 pr-7 text-sm text-muted-foreground">
    <h2 className="text-lg font-bold text-foreground">Connected accounts</h2>
    <p>Link once to use your games on every device. Your library stays private. Choose who sees playtime and achievements in My profile.</p>
  </div><link rel="stylesheet" href="/library-owned/owned.css"/><div ref={ref} className="pb-owned" aria-label="Import store libraries">Loading…</div></>;
}
