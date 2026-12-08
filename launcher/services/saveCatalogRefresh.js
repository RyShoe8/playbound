"use strict";
const { refreshEditionFixes } = require("./launchFixes/refresh");

// Run inside the save guard before manual mutation. Persist null revocations
// as well as explicit saves:false, so an offline retry cannot resurrect them.
function createSaveCatalogRefresh({ ensureCatalogEntry, resolveEditionForInstall, loadState, saveState, ensureGameInstallRecord }) {
  return async function refresh(slug, editionSlug) {
    // The normalizer synthesizes legacy edition entries without persisting
    // them (and omits some summary fields). Update the original record instead
    // of migrating it here, preserving all launch/install metadata.
    const installedRecord = raw => {
      const installed = ensureGameInstallRecord(raw).editions?.[editionSlug];
      if (!installed) return null;
      return raw?.editions && typeof raw.editions === "object" ? installed : raw;
    };
    const entry = await ensureCatalogEntry(slug, true);
    const installed = installedRecord(loadState()[slug]);
    const result = await refreshEditionFixes({ gameFixes: entry?.fixes,
      cachedEditionFixes: installed?.editionFixes, editionSlug,
      loadEdition: key => resolveEditionForInstall(slug, key) });
    if (result.refreshed && installed) {
      // Re-read after network waits; never write a stale install record over a
      // concurrent update or Locate operation.
      const state = loadState();
      const current = installedRecord(state[slug]);
      if (current && current.exe === installed.exe && current.dir === installed.dir &&
          JSON.stringify(current.editionFixes) !== JSON.stringify(result.editionFixes)) {
        current.editionFixes = result.editionFixes;
        saveState(state);
      }
    }
  };
}
module.exports = { createSaveCatalogRefresh };
