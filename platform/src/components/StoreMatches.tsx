import { searchSteam } from "@/lib/commerce/storeSearch";

// Only rendered for submitted, unfiltered searches with no matching title in
// the catalog or personal library. No session, library data or partial input
// is sent with the store lookup.
export async function StoreMatches({ query, requested }: { query: string; requested: boolean }) {
  const term = query.replace(/\s+/g, " ").trim();
  if (term.length < 3 || !/[\p{L}\p{N}]/u.test(term)) return null;
  if (!requested) {
    return (
      <section aria-label="No matching games" className="space-y-2">
        <h2 className="text-lg font-bold">No matching game on PlayBound</h2>
        <p className="text-sm text-muted-foreground">Try a shorter title or check Steam for “{term}”.</p>
        <form action="/search" method="get">
          <input type="hidden" name="q" value={term} />
          <button className="new-button min-h-11" type="submit" name="store" value="steam">Search Steam</button>
        </form>
      </section>
    );
  }
  const hits = await searchSteam(term, { signal: AbortSignal.timeout(2200), revalidate: 3600 })
    .catch(() => []);
  const games = hits.filter(hit => /^[1-9]\d*$/.test(hit.externalId)).slice(0, 6);
  return (
    <section aria-label="Steam search results" className="space-y-3">
      <h2 className="text-lg font-bold">On Steam</h2>
      <p className="text-sm text-muted-foreground">
        {games.length ? "These titles open on Steam. PlayBound support hasn’t been verified." : "No matching game found on PlayBound."}
      </p>
      {games.map(game => (
        <a key={game.externalId} className="new-button flex min-h-11 items-center justify-between gap-3"
          href={"https://store.steampowered.com/app/" + game.externalId} target="_blank" rel="noopener noreferrer">
          <span className="min-w-0 break-words">{game.title}</span><span aria-hidden="true">↗</span>
        </a>
      ))}
      <a className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        href={"https://store.steampowered.com/search/?term=" + encodeURIComponent(term)} target="_blank" rel="noopener noreferrer">
        Search Steam for “{term}” ↗
      </a>
    </section>
  );
}
