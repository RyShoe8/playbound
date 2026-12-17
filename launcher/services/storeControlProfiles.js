"use strict";
const path = require("node:path");
const index = require("./inputEngine/store-profile-index.json");
const { storeControllerRecipe } = require("./storeControllerPack");
const { compileStoreProfile } = require("./inputEngine/storeProfileTemplates");
const normalizedTitle = value => String(value || "").replace(/[™®]/g, "").trim().toLowerCase();
function storeControlProfile(record, slug, editionSlug = null) {
  // Catalog installs can omit store metadata. Never override a different
  // store identity or apply these previews to a custom edition.
  if (!record?.store && !record?.storeId && (!editionSlug || ["base", "official"].includes(editionSlug))) {
    const steamId = slug === "counter-strike-2" ? "730" : slug === "dayz" ? "221100" : null;
    if (steamId) record = { store: "steam", storeId: steamId };
  }
  if (!record) return null;
  const match = index.find(entry => {
    if (record.store === "steam") return entry.steamIds.includes(String(record.storeId));
    // EA's regional content IDs differ. Require both an exact edition title and
    // executable identity, never a fuzzy title that can match a remaster/sequel.
    return record.store === "ea" && entry.eaTitles.some(title => normalizedTitle(title) === normalizedTitle(record.title)) &&
      entry.executables.includes(path.win32.basename(record.exe || "").toLowerCase());
  });
  if (!match) {
    const recipe = storeControllerRecipe(record);
    return recipe?.strategy === "keyboard_mouse" ? compileStoreProfile(recipe, slug, editionSlug) : null;
  }
  const profile = JSON.parse(JSON.stringify(require(`./inputEngine/profiles/${match.file}`)));
  return { ...profile, gameSlug: slug, editionSlug };
}
module.exports = { storeControlProfile };
