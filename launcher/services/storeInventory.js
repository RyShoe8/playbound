"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { readEaInstall } = require("./eaInventory");

function inside(root, file) {
  const relative = path.relative(root, file);
  return relative && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function gogInstall(dir, id) {
  try {
    const file = path.join(dir, "goggame-" + id + ".info");
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return null;
    const info = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (String(info.gameId) !== id || (info.rootGameId && String(info.rootGameId) !== id)) return null;
    const tasks = Array.isArray(info.playTasks) ? info.playTasks.filter(t => t?.isPrimary === true && t.type === "FileTask") : [];
    const relative = tasks.length === 1 ? tasks[0].path : null;
    const result = { title: info.name };
    if (typeof relative !== "string" || !/\.exe$/i.test(relative) || /^[\\/]|:/.test(relative) ||
        relative.split(/[\\/]/).includes("..")) return result;
    const exe = path.resolve(dir, ...relative.split(/[\\/]/));
    if (inside(dir, exe) && fs.existsSync(exe) && fs.statSync(exe).isFile() && inside(fs.realpathSync(dir), fs.realpathSync(exe)) &&
        !/unins|setup|crash|report/i.test(path.basename(exe))) result.exe = exe;
    return result;
  } catch { return null; }
}

/** Enumerate installed records, not owned accounts or arbitrary disk executables. */
/**
 * `accept(record)`, when given, is asked before any executable lookup, so a
 * search for one game does not walk every other installed game's folder.
 */
function readStoreInventory({ steamRoots = [], epicManifestRoots = [], gameRoots = [], uninstallRows = [], findExecutable, accept, gogProducts }) {
  const records = [];
  const seen = new Set();
  const isFile = (file) => { try { return fs.statSync(file).isFile(); } catch { return false; } };
  function add(record, preferred, exact = false, metadata) {
    if (typeof record.title !== "string" || !record.title.trim() || typeof record.dir !== "string" || !path.isAbsolute(record.dir)) return;
    try { if (!fs.statSync(record.dir).isDirectory()) return; } catch { return; }
    if (/dedicated server|redistributable|steamworks shared|proton|steam linux runtime/i.test(record.title)) return;
    const key = record.dir.toLowerCase();
    if (seen.has(key)) return;
    if (typeof accept === "function" && !accept(record)) return;
    // Only override a registered icon for an explicitly reviewed catalog product.
    if (metadata || (record.store === "gog" && gogProducts?.has(record.storeId))) {
      const install = metadata || gogInstall(record.dir, record.storeId);
      if (install?.exe) {
        preferred = install.exe;
        record.gogPrimary = true;
      }
    }
    const exe = preferred && inside(record.dir, preferred) && isFile(preferred) && !/unins|setup|crash|report/i.test(path.basename(preferred))
      ? preferred : exact ? null : findExecutable(record.dir);
    if (!exe || !inside(record.dir, exe) || !isFile(exe)) return;
    seen.add(key);
    records.push({ ...record, exe });
  }
  for (const root of epicManifestRoots) {
    let names;
    try { names = fs.readdirSync(root); } catch { continue; }
    for (const name of names.filter((name) => /\.item$/i.test(name))) {
      try {
        const item = JSON.parse(fs.readFileSync(path.join(root, name), "utf8").replace(/^\uFEFF/, ""));
        if (!item || item.bIsIncompleteInstall === true || item.bIsIncompleteInstall === "true" || item.bIsExecutable === false) continue;
        if (typeof item.AppName !== "string" || !/^[a-z0-9_-]+$/i.test(item.AppName)) continue;
        if (item.MainGameAppName && item.MainGameAppName !== item.AppName) continue;
        if (Array.isArray(item.AppCategories) && item.AppCategories.length && !item.AppCategories.includes("games")) continue;
        if (typeof item.InstallLocation !== "string" || typeof item.LaunchExecutable !== "string" || !/\.exe$/i.test(item.LaunchExecutable)) continue;
        const exe = path.resolve(item.InstallLocation, item.LaunchExecutable);
        add({ slug: `custom-epic-${item.AppName.toLowerCase()}`, title: item.DisplayName, dir: item.InstallLocation,
          store: "epic", storeId: item.AppName,
          storeNamespace: item.CatalogNamespace, storeItemId: item.CatalogItemId }, exe, true);
      } catch { /* A stale or damaged manifest must not hide other installs. */ }
    }
  }
  for (const root of steamRoots) {
    const apps = path.join(root, "steamapps");
    let names;
    try { names = fs.readdirSync(apps); } catch { continue; }
    for (const name of names) {
      const id = /^appmanifest_(\d+)\.acf$/i.exec(name)?.[1];
      if (!id) continue;
      try {
        const text = fs.readFileSync(path.join(apps, name), "utf8");
        const value = (key) => new RegExp(`"${key}"\\s*"([^"]*)"`, "i").exec(text)?.[1];
        if (value("appid") !== id || !(Number(value("StateFlags")) & 4)) continue;
        const folder = value("installdir");
        if (!folder || /[\\/]/.test(folder) || folder === ".." || folder === ".") continue;
        add({ slug: `custom-steam-${id}`, title: value("name"), dir: path.join(apps, "common", folder), store: "steam", storeId: id });
      } catch { /* A damaged manifest must not hide the other installed games. */ }
    }
  }
  for (const row of uninstallRows) {
    const registeredDir = String(row.InstallLocation || "").replace(/^"|"$/g, "").trim();
    const ea = readEaInstall(registeredDir);
    if (ea) add(ea);
    const id = /^GOG (\d+)(?:_is1)?$/i.exec(String(row.PSChildName || ""))?.[1];
    if (!id) continue;
    const dir = String(row.InstallLocation || "").replace(/^"|"$/g, "").trim();
    const icon = String(row.DisplayIcon || "").replace(/,\s*-?\d+$/, "").replace(/^"|"$/g, "");
    add({ slug: `custom-gog-${id}`, title: row.DisplayName, dir, store: "gog", storeId: id }, /\.exe$/i.test(icon) ? icon : null);
  }
  // Offline GOG installers retain game metadata even without Galaxy/registry entries.
  for (const root of gameRoots) {
    let folders;
    try { folders = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const folder of folders.filter((folder) => folder.isDirectory())) {
      const dir = path.join(root, folder.name);
      const ea = readEaInstall(dir);
      if (ea) add(ea);
      let names;
      try { names = fs.readdirSync(dir); } catch { continue; }
      for (const name of names.filter((name) => /^goggame-\d+\.info$/i.test(name))) {
        const id = /^goggame-(\d+)\.info$/i.exec(name)[1];
        const metadata = gogInstall(dir, id);
        if (metadata) add({ slug: `custom-gog-${id}`, title: metadata.title, dir, store: "gog", storeId: id }, null, false, metadata);
      }
    }
  }
  return records;
}

module.exports = { readStoreInventory };
