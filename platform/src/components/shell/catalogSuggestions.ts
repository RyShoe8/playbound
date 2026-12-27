import { createGameSearch } from "../../../public/library-owned/gameSearch.mjs";
import type { CatalogDocument } from "@/lib/catalogSearch";

export type Hit = Pick<CatalogDocument, "slug" | "title" | "genre">;

function suggestions(documents: CatalogDocument[]) {
  const rank = createGameSearch(documents);
  const recent = new Map<string, Hit[]>();
  return (query: string) => {
    const key = query.trim().toLowerCase().replace(/\s+/g, " ");
    if (key.length < 2) return [];
    const cached = recent.get(key);
    if (cached) return cached;
    const hits = rank(key).slice(0, 6).map(({ title, slug, genre }) => ({ title, slug, genre }));
    if (recent.size >= 64) recent.delete(recent.keys().next().value!);
    recent.set(key, hits);
    return hits;
  };
}

export type Suggestions = ReturnType<typeof suggestions>;
let pending: Promise<Suggestions> | undefined;
let current: { search: Suggestions; expires: number } | undefined;

// One public snapshot per tab, shared by mobile and desktop headers. Never
// pass private library hits into this cache. Failed loads are retried on focus.
export function loadSuggestions(): Promise<Suggestions> {
  if (current && Date.now() < current.expires) return Promise.resolve(current.search);
  if (!pending) {
    pending = fetch("/api/search/index", { credentials: "omit" })
      .then(async response => {
        if (!response.ok) throw new Error("Catalog unavailable");
        const search = suggestions(await response.json());
        current = { search, expires: Date.now() + 60_000 };
        return search;
      })
      .finally(() => { pending = undefined; });
  }
  return pending;
}
