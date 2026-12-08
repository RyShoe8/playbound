"use strict";
const { refreshEditionFixes } = require("./launchFixes/refresh");

// Run inside the save guard before manual mutation. Persist null revocations
// as well as explicit saves:false, so an offline retry cannot resurrect them.
function createSaveCatalogRefresh({ ensureCatalogEntry, resolveEditionForInstall, loadState, saveState, ensureGameInstallRecord }) {
  return async function refresh(slug, editionSlug) {
    const entry = await ensureCatalogEntry(slug, true);
    const game = ensureGameInstallRecord(loadState()[slug]);
    const installed = game.editions?.[editionSlug];
    const result = await refreshEditionFixes({ gameFixes: entry?.fixes,
      cachedEditionFixes: installed?.editionFixes, editionSlug,
      loadEdition: key => resolveEditionForInstall(slug, key) });
    if (result.refreshed && installed) {
      // Re-read after network waits; never write a stale install record over a
      // concurrent update or Locate operation.
      const state = loadState();
      const current = state[slug]?.editions?.[editionSlug];
      if (current && current.exe === installed.exe && current.dir === installed.dir &&
          JSON.stringify(current.editionFixes) !== JSON.stringify(result.editionFixes)) {
        current.editionFixes = result.editionFixes;
        saveState(state);
      }
    }
  };
}
module.exports = { createSaveCatalogRefresh };
