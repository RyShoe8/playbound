"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

export type LibraryMembership = { games: string[]; editions: Record<string, string[]> };

const EMPTY: LibraryMembership = { games: [], editions: {} };
let cached: { userId: string; at: number; data: LibraryMembership } | null = null;
let inflight: Promise<LibraryMembership> | null = null;
const listeners = new Set<(m: LibraryMembership) => void>();
const TTL_MS = 60_000;

/** Pure: is this game, or this edition of it, in the library? */
export function isInLibrary(m: LibraryMembership | null | undefined, slug: string, editionSlug?: string | null): boolean {
  if (!m || !slug) return false;
  if (editionSlug) return Boolean(m.editions[slug]?.includes(editionSlug));
  return m.games.includes(slug);
}

function load(userId: string): Promise<LibraryMembership> {
  if (cached && cached.userId === userId && Date.now() - cached.at < TTL_MS) return Promise.resolve(cached.data);
  if (inflight) return inflight;
  inflight = fetch("/api/library/membership", { credentials: "same-origin" })
    .then((res) => (res.ok ? res.json() : EMPTY))
    .then((data: LibraryMembership) => {
      const clean = { games: Array.isArray(data?.games) ? data.games : [], editions: data?.editions || {} };
      cached = { userId, at: Date.now(), data: clean };
      listeners.forEach((fn) => fn(clean));
      return clean;
    })
    .catch(() => EMPTY)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Drop the cached answer after the library changes on this page. */
export function invalidateLibraryMembership() {
  cached = null;
}

/**
 * The signed-in player's library, shared by every card on the page through
 * one request. Signed out, or before it loads, nothing is in the library.
 */
export function useLibraryMembership(): LibraryMembership {
  const { data: session, status } = useSession();
  const userId = session?.user?.id || "";
  const [membership, setMembership] = useState<LibraryMembership>(
    cached && cached.userId === userId ? cached.data : EMPTY
  );
  const active = status === "authenticated" && Boolean(userId);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const onChange = (m: LibraryMembership) => {
      if (live) setMembership(m);
    };
    listeners.add(onChange);
    void load(userId).then(onChange);
    return () => {
      live = false;
      listeners.delete(onChange);
    };
  }, [active, userId]);
  return active ? membership : EMPTY;
}

/** "In Library" in place of a price label, when the player has it. */
export function useLibraryPriceLabel(price: string, slug: string, editionSlug?: string | null): string {
  const membership = useLibraryMembership();
  return isInLibrary(membership, slug, editionSlug) ? "IN LIBRARY" : price;
}
