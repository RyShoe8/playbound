"use strict";
// Static metadata only; never execute Lua. Layout/dependency contract:
// https://api.luanti.org/mods/ (mod.conf, modpacks and legacy depends.txt).
const fs = require("node:fs");
const path = require("node:path");
const NAME = /^[a-z0-9_]+$/;
function stat(file) { try { return fs.lstatSync(file); } catch (error) { if (error.code === "ENOENT") return null; throw error; } }
function text(file) {
  const before = stat(file);
  if (!before) return null;
  if (!before.isFile() || before.isSymbolicLink() || before.size > 65536) throw new Error("Unsafe mod metadata");
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  const same = b => b && b.isFile() && !b.isSymbolicLink() && before.dev === b.dev && before.ino === b.ino &&
    before.size === b.size && before.mtimeMs === b.mtimeMs && before.ctimeMs === b.ctimeMs;
  try {
    if (!same(fs.fstatSync(fd))) throw new Error("Changed mod metadata");
    const bytes = Buffer.alloc(65537); const count = fs.readSync(fd, bytes, 0, bytes.length, 0);
    if (count !== before.size || !same(fs.fstatSync(fd)) || !same(stat(file))) throw new Error("Changed mod metadata");
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, count));
  } finally { fs.closeSync(fd); }
}
function validateInstalledLuantiDependencies({ installRoot, gameId, enabledMods }) {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(gameId) || !Array.isArray(enabledMods) || enabledMods.some(name => !NAME.test(name))) return false;
    const mods = new Map(), selected = new Set(); let count = 0;
    function scan(dir, bundled, depth = 0) {
      const st = stat(dir); if (!st) return;
      if (!st.isDirectory() || st.isSymbolicLink() || depth > 6) throw new Error("Unsafe mod directory");
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (++count > 10000 || entry.isSymbolicLink()) throw new Error("Unsafe mod directory");
        if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
        const folder = path.join(dir, entry.name);
        if (stat(path.join(folder, "modpack.conf")) || stat(path.join(folder, "modpack.txt"))) { scan(folder, bundled, depth + 1); continue; }
        const init = stat(path.join(folder, "init.lua"));
        if (!init?.isFile() || init.isSymbolicLink()) throw new Error("Missing mod entrypoint");
        const config = text(path.join(folder, "mod.conf")) || "";
        const values = {};
        for (const line of config.split(/\r?\n/)) {
          const match = /^\s*(name|depends)\s*=\s*(.*?)\s*$/.exec(line);
          if (!match) continue;
          if (Object.hasOwn(values, match[1])) throw new Error("Ambiguous mod metadata");
          values[match[1]] = match[2];
        }
        const name = values.name || entry.name;
        if (!NAME.test(name) || mods.has(name)) throw new Error("Ambiguous mod identity");
        const depends = values.depends !== undefined ? values.depends.split(",").map(x => x.trim()).filter(Boolean)
          : (text(path.join(folder, "depends.txt")) || "").split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.endsWith("?"));
        if (depends.some(dep => !NAME.test(dep))) throw new Error("Unknown dependencies");
        mods.set(name, depends); if (bundled) selected.add(name);
      }
    }
    const gameMods = path.join(installRoot, "games", gameId, "mods");
    if (!stat(gameMods)) return false;
    scan(gameMods, true); scan(path.join(installRoot, "mods"), false);
    for (const name of enabledMods) selected.add(name);
    return selected.size > 0 && [...selected].every(name => mods.has(name) && mods.get(name).every(dep => selected.has(dep)));
  } catch { return false; }
}
module.exports = { validateInstalledLuantiDependencies };
