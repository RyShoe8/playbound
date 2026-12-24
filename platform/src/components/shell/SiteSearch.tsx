"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "@/components/icons";

type Hit = { slug: string; title: string; genre: string };

/** The header's search box. Matching games appear while typing; Enter opens the full results. */
export function SiteSearch({ placeholder }: { placeholder: string }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ q: string; games: Hit[] }>({ q: "", games: [] });
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const list = useId();
  const q = text.trim();

  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch("/api/search/suggest?q=" + encodeURIComponent(q), { signal: controller.signal })
        .then(async response => { if (response.ok) setFound({ q, games: (await response.json()).games }); })
        .catch(() => { /* Enter still searches. */ });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [q]);

  const games = q.length < 2 ? [] : found.games;
  const shown = open && games.length > 0;
  return (
    <form ref={form} action="/search" role="search"
      onFocus={() => setOpen(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => {
        if (event.key === "Escape") { setOpen(false); return; }
        if (!shown || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault();
        const stops = Array.from(form.current!.querySelectorAll<HTMLElement>("input, a"));
        const at = stops.indexOf(document.activeElement as HTMLElement);
        stops[(at + (event.key === "ArrowDown" ? 1 : -1) + stops.length) % stops.length].focus();
      }}>
      <Search size={17} />
      <input name="q" type="search" aria-label="Search all of PlayBound" placeholder={placeholder}
        autoComplete="off" aria-controls={shown ? list : undefined}
        value={text} onChange={event => { setText(event.target.value); setOpen(true); }} />
      {shown && <ul id={list} className="pb-suggest" aria-label="Matching games">
        {games.map(game => <li key={game.slug}>
          <Link href={"/games/" + game.slug} onClick={() => { setOpen(false); setText(""); }}>
            <strong>{game.title}</strong><small>{game.genre}</small>
          </Link>
        </li>)}
        <li><Link href={"/search?q=" + encodeURIComponent(q)} onClick={() => setOpen(false)}>See all results for “{q}”</Link></li>
      </ul>}
    </form>
  );
}
