"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

export function ControlTypeSwitcher({ options }: {
  options: Array<{ id: string; label: string; content: ReactNode }>;
}) {
  const [selected, setSelected] = useState(options[0]?.id);
  const prefix = useId();
  const active = options.some((option) => option.id === selected) ? selected : options[0]?.id;
  return <div className="min-w-0 space-y-5">
    <div role="group" aria-label="Control type" className="flex flex-wrap gap-2 rounded-xl border border-border bg-muted/30 p-2">
      {options.map((option) => <button
        key={option.id}
        type="button"
        aria-pressed={active === option.id}
        aria-controls={`${prefix}-${option.id}`}
        onClick={() => setSelected(option.id)}
        className={`min-h-11 flex-1 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors sm:flex-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${active === option.id ? "border-primary bg-primary text-primary-foreground" : "border-transparent bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"}`}
      >{option.label}</button>)}
    </div>
    {options.map((option) => <div key={option.id} id={`${prefix}-${option.id}`} hidden={active !== option.id}>
      {option.content}
    </div>)}
  </div>;
}

/** Preserve old shared #controls links after moving the reference out of Overview. */
export function LegacyControlsAnchor({ slug, active }: { slug: string; active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (active) return;
    const follow = () => {
      if (window.location.hash === "#controls") router.replace(`/games/${encodeURIComponent(slug)}?tab=controls#controls`);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [active, router, slug]);
  return null;
}
