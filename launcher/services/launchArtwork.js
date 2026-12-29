"use strict";

// Old catalog responses may use editionSlug or have no usable edition list.
function editionForDisplay(meta, edition) {
  if (!edition || !Array.isArray(meta?.editions)) return undefined;
  return meta.editions.find(item => (item?.editionSlug || item?.slug) === edition);
}

function artworkUrl(value, resolve) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = resolve(value.trim());
    return typeof url === "string" && /^https:\/\//i.test(url) && URL.canParse(url) ? url : null;
  } catch {
    // A stale optional image must not interrupt game startup.
    return null;
  }
}

// Preserve the selected edition. Official editions aren't shown as separate
// choices in the catalog. Keep the older catalog and local fallbacks working.
function launchArtwork(meta, local, edition, resolve) {
  const selected = editionForDisplay(meta, edition);
  const official = !edition || ["official", "default", "__base__"].includes(edition);
  const installed = local?.editions?.[edition];
  const steamId = /^custom-steam-([1-9]\d{0,9})$/.exec(local?.slug || meta?.slug)?.[1];
  const store = steamId && official && "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + steamId;
  const choices = [
    selected?.linkedArt?.wide,
    official && meta?.linkedArt?.wide,
    selected?.linkedArt?.logo,
    selected?.heroImage,
    installed?.heroImage,
    selected?.linkedArt?.poster,
    selected?.coverImage,
    installed?.coverImage,
    official && meta?.baseHeroImage,
    store && store + "/library_hero_2x.jpg",
    store && store + "/library_hero.jpg",
    Array.isArray(meta?.screenshots) && meta.screenshots[0],
    official && meta?.linkedArt?.poster,
    meta?.coverImage,
    local?.coverImage,
  ];
  const urls = [];
  for (const candidate of choices) {
    const url = artworkUrl(candidate, resolve);
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}
module.exports = { launchArtwork, editionForDisplay, artworkUrl };
