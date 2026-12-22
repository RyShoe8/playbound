// Resolve imported copies only against games already installed through PlayBound.
// Keep release qualifiers and sequel numbers unless a specific store alias is known.
function titleKey(title) {
  return (title || "").replace(/[™®©]/gu, "").normalize("NFKC").toLowerCase()
    .replace(/[\u0027\u2018\u2019]/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** @param {{ slug: string, title?: string, steamAppId?: string | number }[]} games */
export function installedGameOwner(games) {
  const titles = new Map();
  const products = new Map();
  function index(map, key, game) {
    if (key && (!map.has(key) || map.get(key)?.slug !== game.slug)) {
      map.set(key, map.has(key) ? null : game);
    }
  }
  for (const game of games) {
    index(titles, titleKey(game.title), game);
    if (game.steamAppId) index(products, String(game.steamAppId), game);
    if (game.slug === "morrowind") {
      for (const suffix of ["GotY", "Game of the Year Edition"]) {
        index(titles, titleKey("The Elder Scrolls III: Morrowind " + suffix), game);
      }
    }
  }
  /** @param {string} slug @param {string | undefined} title @returns {string} */
  return (slug, title) => {
    if (typeof slug !== "string" || !slug.startsWith("custom-")) return slug;
    const steam = /^custom-steam-(\d+)$/.exec(slug)?.[1];
    if (steam && products.has(steam)) return products.get(steam)?.slug || slug;
    const match = titles.get(titleKey(title));
    if (steam && match?.steamAppId && String(match.steamAppId) !== steam) return slug;
    return match?.slug || slug;
  };
}

/**
 * Index product IDs separately from titles. An identical name can connect
 * copies across stores, but cannot collapse two products on the same store.
 * @param {{slug:string,title?:string,sources?:string[],steamAppId?:string|number}[]} rows
 */
export function storeCopyIndex(rows) {
  const exact = new Map(), titles = new Map(), products = new Map();
  function remember(slug, title) {
    const key = titleKey(title);
    if (!key) return;
    const matches = titles.get(key) || new Set();
    matches.add(slug);
    titles.set(key, matches);
  }
  function attach(owner, id) {
    exact.set(id, owner);
    const store = id.match(/^custom-([^-]+)-/)?.[1];
    if (!store) return;
    const owned = products.get(owner) || new Map();
    owned.set(store, id);
    products.set(owner, owned);
  }
  for (const row of rows) {
    remember(row.slug, row.title);
    attach(row.slug, row.slug);
    if (row.steamAppId) attach(row.slug, "custom-steam-" + row.steamAppId);
    for (const id of row.sources || []) attach(row.slug, id);
  }
  /** @param {string} id @param {string} title @param {string} [resolved] @returns {string} */
  return function match(id, title, resolved) {
    if (exact.has(id)) return exact.get(id);
    const store = id.match(/^custom-([^-]+)-/)?.[1];
    const options = titles.get(titleKey(title));
    const candidate = resolved && exact.has(resolved) ? exact.get(resolved)
      : options?.size === 1 ? options.values().next().value : undefined;
    const owner = candidate && !products.get(candidate)?.has(store) ? candidate : id;
    attach(owner, id);
    remember(owner, title);
    return owner;
  };
}
