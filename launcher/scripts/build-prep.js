/**
 * Shared prep steps for every platform before electron-builder runs.
 * Mirrors the catalog / cadence / syntax steps in build-windows.js so
 * Mac and Linux ship the same bundled catalog as Windows.
 */
"use strict";

const path = require("path");
const { spawnSync } = require("child_process");

const TAG = "[build-prep]";
const launcherDir = path.join(__dirname, "..");

function run(label, scriptPath) {
  console.log(`${TAG} → ${label}`);
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: launcherDir,
    stdio: "inherit",
    env: process.env,
  });
  if (result.error) {
    throw new Error(`${label} could not start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status}.`);
  }
}

/**
 * Per-game launch fixes live in the catalog (launcherInstall.fixes), and the
 * bundled catalog is what a fresh or offline launcher starts with. A build
 * whose catalog.js carries none would ship with every migrated fix missing.
 */
function requireCatalogFixes() {
  const catalogPath = path.join(__dirname, "..", "catalog.js");
  delete require.cache[require.resolve(catalogPath)];
  const games = require(catalogPath);
  const bySlug = new Map((Array.isArray(games) ? games : []).filter((g) => g?.slug).map((g) => [g.slug, g]));
  const has = (g) => g && g.fixes && typeof g.fixes === "object" && Object.keys(g.fixes).length > 0;
  // Every game whose fixes moved out of launcher code must carry them now.
  const migrated = Object.keys(require("../services/launchFixes/catalogFixes.migrated.json"));
  const missing = migrated.filter((slug) => bySlug.has(slug) && !has(bySlug.get(slug)));
  if (missing.length) {
    throw new Error(
      `catalog.js is missing launch fixes for ${missing.join(", ")}. ` +
        "Apply the catalog wave that adds launcherInstall.fixes, then rebuild."
    );
  }
  console.log(`${TAG} ${[...bySlug.values()].filter(has).length} game(s) carry catalog launch fixes.`);
}

function main() {
  run("Syncing game catalog", path.join(__dirname, "sync-catalog.js"));
  requireCatalogFixes();
  run("Syncing poll cadences", path.join(__dirname, "sync-cadence.js"));
  run("Checking launcher syntax", path.join(__dirname, "check-launcher-syntax.js"));
  run("Testing the running launcher", path.join(__dirname, "run-smoke.js"));
  console.log(`${TAG} Prep complete.`);
}

main();
