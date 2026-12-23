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
