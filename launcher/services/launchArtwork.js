"use strict";

// Preserve the selected edition. Official editions aren't shown as separate
// choices in the catalog. Keep the older catalog and local fallbacks working.
function launchArtwork(meta, local, edition, resolve) {
  const selected = meta?.editions?.find((candidate) => candidate.slug === edition);
  const official = !edition || ["official", "default", "__base__"].includes(edition);
  const installed = local?.editions?.[edition];
  const steamId = /^custom-steam-([1-9]\d{0,9})$/.exec(local?.slug || meta?.slug)?.[1];
  const store = steamId && official && "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + steamId;
  const choices = [
    selected?.linkedArt?.wide,
    official && meta?.linkedArt?.wide,
    selected?.heroImage,
    selected?.coverImage,
    installed?.heroImage,
    installed?.coverImage,
    official && meta?.baseHeroImage,
    store && store + "/library_hero_2x.jpg",
    store && store + "/library_hero.jpg",
    meta?.screenshots?.[0],
    selected?.linkedArt?.poster,
    official && meta?.linkedArt?.poster,
    meta?.coverImage,
    local?.coverImage,
  ];
  const urls = [];
  for (const candidate of choices) {
    if (typeof candidate !== "string" || !candidate.trim()) continue;
    const url = resolve(candidate);
    if (/^https:\/\//i.test(url) && !urls.includes(url)) urls.push(url);
  }
  return urls;
}
module.exports = { launchArtwork };
