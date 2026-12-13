"use strict";

const path = require("node:path");

function installKeys(game) {
  const keys = new Set();
  const normalize = value => process.platform === "win32" ? path.normalize(value).toLowerCase() : path.normalize(value);
  for (const copy of [game, ...Object.values(game.editions || game.installedEditions || {})]) {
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

// Catalog editions can share binaries. Only collapse an alias introduced by import.
function uniqueLibraryInstalls(items, existing = []) {
  const seen = new Set();
  const hidden = new Set();
  const index = game => { for (const key of installKeys(game)) seen.add(key); };
  for (const game of existing) index(game);
  const imported = game => game.custom || game.slug?.startsWith("custom-");
  for (const game of items) if (!imported(game)) index(game);
  for (const game of items) {
    if (!imported(game)) continue;
    if ([...installKeys(game)].some(key => seen.has(key))) hidden.add(game);
    else index(game);
  }
  return items.filter(game => !hidden.has(game));
}
module.exports = { uniqueLibraryInstalls };
