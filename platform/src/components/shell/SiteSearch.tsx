"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "@/components/icons";

type Hit = { slug: string; title: string; genre: string };
type Results = { q: string; games: Hit[]; accountId?: string };

export function SiteSearch({ placeholder, accountId }: { placeholder: string; accountId?: string }) {
  const [text, setText] = useState("");
  const [catalog, setCatalog] = useState<Results>();
  const [library, setLibrary] = useState<Results>();
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const touchingList = useRef(false);
  const list = useId();
  const q = text.trim();
  const shown = open && q.length >= 2;

  useEffect(() => {
    if (!shown) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function suggest(personal: boolean) {
      const path = personal ? "/api/search/library" : "/api/search/suggest";
      let games: Hit[] = [];
      try {
        const response = await fetch(path + "?q=" + encodeURIComponent(q), {
          signal, cache: personal ? "no-store" : "default",
        });
        if (response.ok) games = (await response.json()).games ?? [];
      } catch { /* The full search link remains available. */ }
      if (signal.aborted) return;
      if (personal) setLibrary({ q, accountId, games });
      else setCatalog({ q, games });
    }
    const timer = setTimeout(() => void suggest(false), 180);
    const personal = accountId && q.length >= 3 ? setTimeout(() => void suggest(true), 350) : undefined;
    return () => { clearTimeout(timer); clearTimeout(personal); controller.abort(); };
  }, [shown, q, accountId]);

  useEffect(() => {
    if (!shown) return;
    const outside = (event: PointerEvent) => {
      if (!form.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [shown]);

  const games = catalog?.q === q ? catalog.games : [];
  const owned = accountId && library?.accountId === accountId && library.q === q ? library.games : [];
  const matches = [
    ...games.map(game => ({ ...game, href: "/games/" + game.slug })),
    ...owned.filter(hit => !games.some(game => game.slug === hit.slug))
      .map(game => ({ ...game, href: "/library?view=owned&game=" + encodeURIComponent(game.slug) })),
  ];
  const close = () => setOpen(false);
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
