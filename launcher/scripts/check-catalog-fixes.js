"use strict";

const migrated = require("../services/launchFixes/catalogFixes.migrated.json");

function checkCatalogFixes(games) {
  const rows = new Map((Array.isArray(games) ? games : []).map(g => [g.slug, g]));
  const missing = Object.keys(migrated).filter(slug => {
    const row = rows.get(slug);
    // {} is an intentional rollback. Null/absent is an unapplied migration.
    return row && (!row.fixes || typeof row.fixes !== "object" || Array.isArray(row.fixes));
  });
  if (missing.length) throw new Error(`Catalog lacks launch-fix data for ${missing.join(", ")}. Deploy the catalog API and apply the migration before packaging.`);
  const saveRecipes = require("../services/saveLocations.migrated.json");
  const missingSaves = Object.keys(saveRecipes).filter(slug => {
    if (!rows.has(slug)) return false;
    const value = rows.get(slug).fixes?.saves;
    return value !== false && (!value || typeof value !== "object" || Array.isArray(value));
  });
  if (missingSaves.length) throw new Error(`Catalog lacks migrated save recipes for ${missingSaves.join(", ")}. Apply the save-location migration before packaging.`);
}

if (require.main === module) checkCatalogFixes(require("../catalog"));
module.exports = { checkCatalogFixes };
