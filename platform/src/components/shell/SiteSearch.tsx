"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "@/components/icons";
import { loadSuggestions, type Hit, type Suggestions } from "./catalogSuggestions";

type Results = { q: string; games: Hit[]; accountId?: string };

export function SiteSearch({ placeholder, accountId }: { placeholder: string; accountId?: string }) {
  const [text, setText] = useState("");
  const [index, setIndex] = useState<Suggestions>();
  const [fallback, setFallback] = useState<Results>();
  const [library, setLibrary] = useState<Results>();
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const touchingList = useRef(false);
  const list = useId();
  const q = text.trim();
  const shown = open && q.length >= 2;

  useEffect(() => {
    if (!open) return;
    let active = true;
    loadSuggestions().then(search => {
      if (active) setIndex(() => search);
    }).catch(() => { /* Keep the server fallback available. */ });
    return () => { active = false; };
  }, [open]);

  // Only contact the public suggestion endpoint on a slow or failed cold load.
  useEffect(() => {
    if (!shown || index) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/search/suggest?q=" + encodeURIComponent(q), {
          signal: controller.signal, credentials: "omit",
        });
        if (!response.ok) return;
        const { games } = await response.json();
        if (!controller.signal.aborted) setFallback({ q, games });
      } catch { /* The full search link remains available. */ }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [shown, q, index]);

  useEffect(() => {
    if (!shown || !accountId || q.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/search/library?q=" + encodeURIComponent(q), {
          signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) return;
        const { games } = await response.json();
        if (!controller.signal.aborted) setLibrary({ q, accountId, games });
      } catch { /* Public results stay usable. */ }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [shown, q, accountId]);

  function close() {
    setOpen(false);
    setIndex(undefined);
    setFallback(undefined);
    setLibrary(undefined);
  }

  useEffect(() => {
    if (!shown) return;
    const outside = (event: PointerEvent) => {
      if (!form.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [shown]);

  const games = shown && index ? index(q) : fallback?.q === q ? fallback.games : [];
  const owned = accountId && library?.accountId === accountId && library.q === q ? library.games : [];
  const matches = [
    ...games.map(game => ({ ...game, href: "/games/" + game.slug })),
    ...owned.filter(hit => !games.some(game => game.slug === hit.slug))
      .map(game => ({ ...game, href: "/library?view=owned&game=" + encodeURIComponent(game.slug) })),
  ];
  return (
    <form ref={form} action="/search" role="search" className="pb-site-search"
      onFocus={() => setOpen(true)}
      onBlur={event => {
        // A touch on a result may blur the field before Safari dispatches the click.
        if (!touchingList.current && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={event => {
        if (event.key === "Escape") {
          if (shown) {
            event.preventDefault();
            form.current?.querySelector("input")?.focus();
            close();
          }
          return;
        }
        if (!shown || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault();
        const stops = Array.from(form.current!.querySelectorAll<HTMLElement>("input, a"));
        const at = stops.indexOf(document.activeElement as HTMLElement);
        stops[(at + (event.key === "ArrowDown" ? 1 : -1) + stops.length) % stops.length].focus();
      }}>
      <input name="q" type="search" aria-label="Search all of PlayBound" placeholder={placeholder}
        autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" maxLength={100}
        aria-controls={shown ? list : undefined} onClick={() => setOpen(true)}
        value={text} onChange={event => { setText(event.target.value); setOpen(true); }} />
      <button type="submit" aria-label="Search"><Search size={18} /></button>
      {shown && <ul id={list} className="pb-suggest" aria-label="Search suggestions"
        onPointerDown={() => { touchingList.current = true; }}
        onPointerUp={() => { touchingList.current = false; }}
        onPointerCancel={() => { touchingList.current = false; }}>
        {matches.map(game => <li key={game.slug}>
          <Link prefetch={false} href={game.href}
            onClick={close}>
            <strong>{game.title}</strong><small>{game.genre}</small>
          </Link>
        </li>)}
        <li><Link prefetch={false} href={"/search?q=" + encodeURIComponent(q)} onClick={close}>
          <span>Search for “{q}”</span><small>See all →</small>
        </Link></li>
      </ul>}
    </form>
  );
}
