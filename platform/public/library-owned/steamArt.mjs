// Prefer an explicit import or catalog cover. Older libraries only stored the
// artwork route, which resolves to a landscape header rather than a poster.
export function steamArt(slug, cover, origin = "", backdrop = false) {
  const id = /^custom-steam-([1-9]\d{0,15})$/.exec(slug)?.[1];
  if (!id) return cover ? [cover] : [];
  const lookup = origin + "/api/library/artwork/" + slug;
  const explicit = cover?.split("?")[0] === lookup ? null : cover;
  const assets = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + id;
  return [...new Set([
    backdrop && assets + "/library_hero_2x.jpg",
    backdrop && assets + "/library_hero.jpg",
    explicit,
    assets + "/library_600x900_2x.jpg",
    assets + "/library_600x900.jpg",
    assets + "/header.jpg",
    lookup,
  ].filter(Boolean))];
}
