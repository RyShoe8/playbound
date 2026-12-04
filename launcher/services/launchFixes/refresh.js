"use strict";

const { mergeFixes } = require("./catalogFixes");

/** Refresh edition overrides on Play; retain the last successful recipe offline. */
async function refreshEditionFixes({ gameFixes, cachedEditionFixes, editionSlug, loadEdition }) {
  let editionFixes = cachedEditionFixes;
  let refreshed = false;
  if (editionSlug) {
    try {
      const edition = await loadEdition(editionSlug);
      editionFixes = edition?.installConfig?.playbound_installer?.fixes ?? null;
      refreshed = true;
    } catch {
      // Offline: use the persisted override, including a prior revocation.
    }
  }
  return { fixes: mergeFixes(gameFixes, editionFixes), editionFixes, refreshed };
}

module.exports = { refreshEditionFixes };
