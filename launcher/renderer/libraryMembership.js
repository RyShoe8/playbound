/**
 * Which games and editions are in the player's library, for price labels.
 *
 * A card shows "In Library" in place of its price (or "Free") once the game,
 * or the edition the card is for, is installed on this PC or kept in the
 * account library. Cards render synchronously, so they read what is known
 * now and refresh() repaints every price label on screen when the answer
 * arrives.
 */

const membership = { games: new Set(), editions: new Map() };
let loadedAt = 0;
let inflight = null;
const TTL_MS = 30_000;

/** Pure: fold installed games and the account library into sets. */
export function buildMembership(installed, cloudLib) {
  const games = new Set();
  const editions = new Map();
  const addEdition = (slug, ed) => {
    if (!slug || !ed) return;
    if (!editions.has(slug)) editions.set(slug, new Set());
    editions.get(slug).add(String(ed));
  };
  for (const g of Array.isArray(installed) ? installed : []) {
    if (!g?.slug) continue;
    games.add(g.slug);
    for (const ed of Array.isArray(g.installedEditions) ? g.installedEditions : []) addEdition(g.slug, ed?.editionSlug);
  }
  for (const e of Array.isArray(cloudLib?.entries) ? cloudLib.entries : []) {
    if (e?.gameSlug) games.add(e.gameSlug);
  }
  for (const [slug, eds] of Object.entries(cloudLib?.savedEditionsByGame || {})) {
    for (const ed of Array.isArray(eds) ? eds : []) addEdition(slug, ed);
  }
  return { games, editions };
}

/** Pure: is this game (or this edition of it) in the library? */
export function isInLibrary(m, slug, editionSlug = null) {
  if (!m || !slug) return false;
  if (editionSlug) return Boolean(m.editions.get(slug)?.has(String(editionSlug)));
  return m.games.has(slug);
}

export function inLibrary(slug, editionSlug = null) {
  return isInLibrary(membership, slug, editionSlug);
}

/** Label for a card's price line. */
export function priceOrLibraryLabel(price, slug, editionSlug = null) {
  return inLibrary(slug, editionSlug) ? "In Library" : price;
}

function repaint() {
  if (typeof document === "undefined") return;
  document.querySelectorAll("[data-price-slug]").forEach((el) => {
    const owned = inLibrary(el.dataset.priceSlug, el.dataset.priceEdition || null);
    el.textContent = owned ? "In Library" : el.dataset.priceLabel || "";
    el.classList.toggle("card-price-in-library", owned);
  });
}

/** Reload (at most every 30s unless forced), then repaint price labels. */
export function refreshLibraryMembership({ force = false, connected = false } = {}) {
  if (inflight) return inflight;
  if (!force && Date.now() - loadedAt < TTL_MS) return Promise.resolve();
  const bridge = typeof window !== "undefined" ? window.playbound : null;
  if (!bridge?.getInstalled) return Promise.resolve();
  inflight = Promise.all([
    bridge.getInstalled().catch(() => []),
    connected ? Promise.resolve(bridge.getCloudLibrary?.()).catch(() => null) : Promise.resolve(null),
  ])
    .then(([installed, cloud]) => {
      const next = buildMembership(installed, cloud);
      membership.games = next.games;
      membership.editions = next.editions;
      loadedAt = Date.now();
      repaint();
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
