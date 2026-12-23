"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

const manifests = new Map();

// Steam manifests distinguish installed copies from games merely owned by the account.
async function discoverSteamGames(roots, wanted) {
  const games = new Map();
  for (const root of roots) {
    const apps = path.join(root, "steamapps");
    const files = await fs.readdir(apps).catch(() => []);
    for (const file of files) {
      const id = /^appmanifest_([1-9]\d*)\.acf$/i.exec(file)?.[1];
      if (!id || games.has(id) || (wanted && !wanted.has(id))) continue;
      const manifest = path.join(apps, file);
      try {
        const stat = await fs.stat(manifest);
        if (!stat.isFile() || stat.size > 1024 * 1024) continue;
        const signature = stat.mtimeMs + ":" + stat.size;
        let fields = manifests.get(manifest)?.fields;
        if (!fields || manifests.get(manifest).signature !== signature) {
          const content = await fs.readFile(manifest, "utf8");
          fields = Object.fromEntries(Array.from(content.matchAll(/^\s*"(appid|name|installdir|StateFlags)"\s+"([^"\r\n]+)"/gmi), m => [m[1].toLowerCase(), m[2]]));
          if (manifests.size >= 10000) manifests.delete(manifests.keys().next().value);
          manifests.set(manifest, {signature, fields});
        }
        if (fields.appid !== id || !(Number(fields.stateflags) & 4) || (wanted && Number(fields.stateflags) !== 4) || !fields.name ||
            !fields.installdir || /[\\/:]/.test(fields.installdir) || /^\.{1,2}$/.test(fields.installdir)) continue;
        if (/^(?:Proton(?: |$)|Steam Linux Runtime|Steamworks Common Redistributables)|\bdedicated server\b/i.test(fields.name)) continue;
        const dir = path.join(apps, "common", fields.installdir);
        if (!(await fs.stat(dir)).isDirectory()) continue;
        games.set(id, { slug: "custom-steam-" + id, title: fields.name, steamId: id, exe: manifest, dir });
      } catch { /* A library can disappear while a removable drive is scanned. */ }
    }
  }
  return [...games.values()];
}
module.exports = { discoverSteamGames };
