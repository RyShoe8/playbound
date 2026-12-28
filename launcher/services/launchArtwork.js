"use strict";

// Preserve the selected edition. Official editions aren't shown as separate
// choices in the catalog. Keep the older catalog and local fallbacks working.
function launchArtwork(meta, local, edition, resolve) {
  const selected = meta?.editions?.find((candidate) => candidate.slug === edition);
  const official = !edition || ["official", "default", "__base__"].includes(edition);
  const installed = local?.editions?.[edition];
  const choices = [
    selected?.heroImage,
    selected?.coverImage,
    installed?.heroImage,
    installed?.coverImage,
    official && meta?.baseHeroImage,
    meta?.screenshots?.[0],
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
