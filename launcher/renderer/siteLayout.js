export function homepageSelections(catalog, feed, compatible) {
  const bySlug = new Map(catalog.map(game => [game.slug, game]));
  const resolve = slugs => (slugs || []).map(slug => bySlug.get(slug)).filter(Boolean);
  // The homepage feed and catalog refresh independently. Use publication
  // dates even when the feed predates a newly published game.
  const rank = new Map((feed?.released || []).map((slug, i) => [slug, i]));
  const year = new Date().getFullYear();
  const date = game => Date.parse(game.publishedAt || game.createdAt || "") || 0;
  const released = catalog.filter(game =>
    !game.testing && (!game.status || game.status === "published") &&
    (!game.releaseYear || game.releaseYear <= year) &&
    (!feed?.released || rank.has(game.slug) || game.publishedAt)
  ).sort((a,b) => date(b) - date(a) ||
    (rank.get(a.slug) ?? Infinity) - (rank.get(b.slug) ?? Infinity) ||
    (a.title || "").localeCompare(b.title || ""));
  return {
    released,
    popular: feed ? resolve(feed.popular).slice(0, 24) : catalog.slice(0, 12),
    popularEditions: (feed?.popularEditions || []).filter(item => bySlug.has(item.gameSlug)).slice(0,24).map(item => ({...item,game:bySlug.get(item.gameSlug)})),
    newest: released.slice(0, 12),
    editions: (feed?.editions || []).filter(item => bySlug.has(item.gameSlug) && (!compatible || compatible.edition(item.edition, bySlug.get(item.gameSlug)))).slice(0, 8).map(item => ({...item, game: bySlug.get(item.gameSlug)})),
    mods: (feed?.mods || []).filter(mod => bySlug.has(mod.baseGameSlug) && (!compatible || compatible.mod(mod))).slice(0, 8),
  };
}
export function diversifyOffers(offers, limit) {
  const stores = new Map();
  for (const offer of offers) { const key = offer.store || 'other'; if (!stores.has(key)) stores.set(key, []); stores.get(key).push(offer); }
  const result = [];
  while (result.length < limit && stores.size) {
    for (const [key, queue] of stores) { if (result.length >= limit) break; result.push(queue.shift()); if (!queue.length) stores.delete(key); }
  }
  return result;
}
