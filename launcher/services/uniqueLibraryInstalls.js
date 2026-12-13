"use strict";

const path = require("node:path");

const fs = require("node:fs");
const normalize = value => process.platform === "win32" ? path.normalize(value).toLowerCase() : path.normalize(value);

function copies(game) {
  return [game, ...Object.values(game.editions || game.installedEditions || {})];
}

function installKeys(game) {
  const keys = new Set();
  for (const copy of copies(game)) {
    if (!copy || typeof copy !== "object") continue;
    const { exe, dir } = copy;
    const args = copy.launchArgs?.length ? JSON.stringify(copy.launchArgs) : "";
    if (exe && !/^(?:dosbox.*|javaw?|retroarch|scummvm|wine(?:64)?|steam|emulator)(?:\.exe)?$/i.test(path.basename(exe))) {
      keys.add("exe:" + normalize(exe) + "|" + args);
    }
    if (dir && game.title && !args) keys.add("title-dir:" + normalize(dir) + "|" + game.title.trim().toLowerCase());
    if (dir && copy.store && copy.storeId) keys.add([normalize(dir), copy.store.toLowerCase(), copy.storeId].join("|"));
  }
  return keys;
}

function matchesGogProduct(owner, dir, id) {
  try {
    const filename = path.join(dir, `goggame-${id}.info`);
    const manifest = JSON.parse(fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, ""));
    if (String(manifest.gameId) !== id || !Array.isArray(manifest.playTasks)) return false;
    const tasks = new Set(manifest.playTasks.filter(task => typeof task?.path === "string")
      .map(task => normalize(path.resolve(dir, task.path))));
    return copies(owner).some(copy => copy?.dir && copy.exe && !copy.launchArgs?.length &&
      normalize(copy.dir) === normalize(dir) && tasks.has(normalize(copy.exe)));
  } catch { return false; }
}

// Catalog editions can share binaries. Only collapse an alias introduced by import.
function uniqueLibraryInstalls(items, existing = [], onAlias) {
  const owners = new Map();
  const catalogDirs = new Map();
  const hidden = new Set();
  const imported = game => game.custom || game.slug?.startsWith("custom-");
  const index = game => {
    for (const key of installKeys(game)) if (!owners.has(key)) owners.set(key, game);
    if (imported(game)) return;
    for (const copy of copies(game)) {
      if (!copy?.dir || !copy.exe || copy.launchArgs?.length) continue;
      const key = normalize(copy.dir);
      // A shared directory alone cannot identify which catalog game owns a copy.
      if (!catalogDirs.has(key)) catalogDirs.set(key, game);
      else if (catalogDirs.get(key) !== game) catalogDirs.set(key, null);
    }
  };
  for (const game of existing) index(game);
  for (const game of items) if (!imported(game)) index(game);
  for (const game of items) {
    if (!imported(game)) continue;
    let owner;
    for (const key of installKeys(game)) {
      owner = owners.get(key);
      if (owner) break;
    }
    // GOG can register a launcher executable while PlayBound launches the game
    // directly. Verify the product manifest beside the catalog edition.
    const product = /^custom-gog-(\d+)$/.exec(game.slug || "");
    if (!owner && product && game.dir && !game.launchArgs?.length) {
      const sameFolder = catalogDirs.get(normalize(game.dir));
      if (sameFolder && matchesGogProduct(sameFolder, game.dir, product[1])) owner = sameFolder;
    }
    if (owner) {
      hidden.add(game);
      onAlias?.(game, owner);
    } else index(game);
  }
  return items.filter(game => !hidden.has(game));
}
module.exports = { uniqueLibraryInstalls };
