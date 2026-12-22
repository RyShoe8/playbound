/**
 * FREE vs ALL discovery rules for the launcher.
 *
 * Pure on purpose: the renderer state lives in shared.js. Tests and filters
 * call these with an explicit mode so there is one definition of "visible".
 *
 * Missing accessTier / fromPriceCents counts as FREE, so a launcher built
 * before the catalog API ships those fields does not hide the catalog.
 */

export const DEFAULT_DISCOVERY_MODE = "ALL";

export const PRICE_FILTERS = ["any", "free", "under5", "under10", "under15"];

const PRICE_CAPS = {
  under5: 500,
  under10: 1000,
  under15: 1500,
};

export function parseDiscoveryMode(raw) {
  return raw === "FREE" || raw === "PAID" ? raw : DEFAULT_DISCOVERY_MODE;
}

export function parsePriceFilter(raw) {
  if (raw === "free" || raw === "under5" || raw === "under10" || raw === "under15") return raw;
  return "any";
}

export function accessTierOf(item) {
  return item?.accessTier === "VALUE" ? "VALUE" : "FREE";
}

export function tierVisibleIn(tier, mode) {
  return mode === "ALL" || tier === (mode === "PAID" ? "VALUE" : "FREE");
}

/**
 * Filter anything that reduces to a game slug.
 *
 * `tierBySlug` is optional. When the item itself carries `accessTier`, that
 * wins. Unknown slugs stay visible — same as the site: no slug means not paid.
 */
export function filterByDiscovery(list, mode, slugOf = (item) => item?.slug, tierBySlug) {
  if (mode === "ALL") return list;
  return list.filter((item) => {
    if (item && (item.accessTier === "FREE" || item.accessTier === "VALUE")) {
      return tierVisibleIn(item.accessTier, mode);
    }
    const slug = slugOf(item);
    if (!slug) return true;
    const mapped = tierBySlug?.get?.(slug);
    return tierVisibleIn(mapped || "FREE", mode);
  });
}

export function priceVisibleIn(fromPriceCents, filter, tier) {
  if (filter === "any") return true;
  if (tier === 'VALUE' && !fromPriceCents) return false;
  const price = fromPriceCents ?? 0;
  if (filter === "free") return price === 0;
  const cap = PRICE_CAPS[filter];
  if (typeof cap !== "number") return true;
  return price <= cap;
}

export function filterGamesByPrice(list, filter) {
  const parsed = parsePriceFilter(filter);
  if (parsed === "any") return list;
  return list.filter((g) => priceVisibleIn(g?.fromPriceCents, parsed, g?.accessTier));
}

export function accessPriceLabel(fromPriceCents, tier, source) {
  if (tier === 'VALUE' && !fromPriceCents) return 'PAID';
  if (fromPriceCents == null || fromPriceCents === 0) return "FREE";
  return `${source==="ebay"?"eBay $":"$"}${(fromPriceCents / 100).toFixed(2)}`;
}

/**
 * "−40%" pill for a store sale. The server only sends `percentOff` /
 * `salePercentOff` while the store's current price is below its own list
 * price, so a missing or zero value means no sale.
 */
export function saleBadgeHtml(percentOff, extraClass = "") {
  const pct = Math.round(Number(percentOff));
  if (!Number.isFinite(pct) || pct < 1) return "";
  return `<span class="sale-badge${extraClass ? ` ${extraClass}` : ""}">−${pct}%</span>`;
}

/** Strike-through usual price plus the sale pill, or "" when not on sale. */
export function saleSuffixHtml(listPriceCents, percentOff) {
  const badge = saleBadgeHtml(percentOff);
  if (!badge || typeof listPriceCents !== "number") return "";
  return ` <s class="sale-was">${formatCents(listPriceCents)}</s> ${badge}`;
}

export function formatCents(cents) {
  if (typeof cents !== "number") return "—";
  if (cents === 0) return "Free";
  return `$${(cents / 100).toFixed(2)}`;
}

export function requiresGamePriceLine(gameTitle, fromPriceCents) {
  if (fromPriceCents == null || fromPriceCents === 0) return null;
  return `Requires ${gameTitle} — $${(fromPriceCents / 100).toFixed(2)}`;
}

export function tierBySlugFromCatalog(catalog) {
  const map = new Map();
  for (const game of Array.isArray(catalog) ? catalog : []) {
    if (game?.slug) map.set(game.slug, accessTierOf(game));
  }
  return map;
}

export function fromPriceBySlugFromCatalog(catalog) {
  const map = new Map();
  for (const game of Array.isArray(catalog) ? catalog : []) {
    if (game?.slug) map.set(game.slug, game.fromPriceCents ?? null);
  }
  return map;
}

/**
 * Homepage catalog snapshot, limited to the current Discover mode.
 *
 * The 15-minute live payload is mode-blind. FREE vs ALL is applied here,
 * the same way the rest of the home grids are.
 */
export function scopeCatalogLiveStats(live, mode, tierBySlug) {
  if (!live || mode === "ALL") return live;
  const byGame = filterByDiscovery(live.byGame || [], mode, (g) => g.slug, tierBySlug);
  const editionCountBySlug = live.editionCountBySlug || {};
  const modCountBySlug = live.modCountBySlug || {};
  let editionCount = 0;
  let modCount = 0;
  let playingNow = 0;
  for (const game of byGame) {
    editionCount += Math.max(1, Number(editionCountBySlug[game.slug]) || 0);
    modCount += Number(modCountBySlug[game.slug]) || 0;
    playingNow += Number(game.playingNow) || 0;
  }
  return {
    ...live,
    byGame,
    gameCount: byGame.length,
    editionCount,
    modCount,
    playingNow,
    mostPopular: byGame.slice(0, 3),
  };
}
