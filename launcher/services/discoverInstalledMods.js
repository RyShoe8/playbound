"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");

async function children(dir) {
  return fs.readdir(dir, { withFileTypes: true }).catch(() => []);
}
async function metadata(file) {
  const stat = await fs.lstat(file).catch(() => null);
  return stat?.isFile() && stat.size <= 256 * 1024 ? fs.readFile(file, "utf8").catch(() => "") : "";
}
async function identify(dir, kind) {
  try {
    if (kind === "rimworld") {
      const xml = await metadata(path.join(dir, "About", "About.xml"));
      return [/<packageId>\s*([^<]+?)\s*<\/packageId>/i.exec(xml)?.[1], /<name>\s*([^<]+?)\s*<\/name>/i.exec(xml)?.[1]];
    }
    if (kind === "luanti") {
      const conf = await metadata(path.join(dir, "mod.conf"));
      const id = /^name\s*=\s*([a-z0-9_]+)/m.exec(conf)?.[1];
      return [id, /^title\s*=\s*(.+)/m.exec(conf)?.[1] || id];
    }
    const manifest = JSON.parse((await metadata(path.join(dir, "manifest.json"))).replace(/^\uFEFF/, ""));
    return [manifest.UniqueID, manifest.Name];
  } catch { return []; }
}

async function discoverInstalledMods(games, steamRoots, managed = []) {
  const found = new Map();
  const ownedDirs = new Set(managed.filter(mod => mod.dir).map(mod => path.resolve(mod.dir)));
  function add(mod) {
    if (!ownedDirs.has(path.resolve(mod.dir)) && !found.has(mod.slug)) found.set(mod.slug, { ...mod, external: true });
  }
  for (const game of games) {
    const { slug: baseGameSlug, dir, steamId } = game;
    if (!dir || !path.isAbsolute(dir)) continue;
    if (/^[1-9]\d*$/.test(steamId || "")) {
      for (const root of steamRoots) {
        const content = path.join(root, "steamapps", "workshop", "content", String(steamId));
        for (const item of await children(content)) {
          if (!item.isDirectory() || !/^[1-9]\d{0,19}$/.test(item.name)) continue;
          const folder = path.join(content, item.name);
          if (!(await children(folder)).length) continue;
          const [, name] = await identify(folder, "rimworld");
          add({ slug: "external-workshop-" + item.name, title: name || "Workshop item " + item.name, dir: folder, baseGameSlug, workshopId: item.name });
        }
      }
    }
    if (/^World of Warcraft(?: Classic(?: Era)?)?$/i.test(game.title || "")) {
      const flavor = /Era$/i.test(game.title) ? "_classic_era_" : /Classic$/i.test(game.title) ? "_classic_" : "_retail_";
      const install = path.basename(dir).toLowerCase() === flavor ? dir : path.join(dir, flavor);
      const addons = path.join(install, "Interface", "AddOns");
      for (const item of await children(addons)) {
        if (!item.isDirectory() || /^Blizzard_/i.test(item.name)) continue;
        const folder = path.join(addons, item.name);
        const toc = (await children(folder)).find(file => file.isFile() && file.name.toLowerCase().endsWith(".toc"));
        if (!toc) continue;
        const text = await metadata(path.join(folder, toc.name));
        const title = /^##\s*Title:\s*([^\r\n]+)/im.exec(text)?.[1]?.replace(/\|c[\da-f]{8}|\|r/ig, "").trim();
        if (title) {
          const hash = createHash("sha256").update(baseGameSlug + "/" + item.name.toLowerCase()).digest("hex").slice(0, 32);
          add({ slug: "external-local-" + hash, title: title.slice(0, 256), dir: folder, baseGameSlug });
        }
      }
    }
    const kind = /^(?:Stardew Valley|RimWorld|Luanti|Minetest)$/i.test(game.title) ? game.title.toLowerCase() : null;
    if (!kind) continue;
    const modRoot = path.join(dir, /luanti|minetest/.test(kind) ? "mods" : "Mods");
    async function inspect(parent, depth) {
      for (const item of await children(parent)) {
        if (!item.isDirectory()) continue;
        const folder = path.join(parent, item.name);
        const [id, name] = await identify(folder, kind === "minetest" ? "luanti" : kind);
        if (typeof id === "string" && typeof name === "string" && name.trim()) {
          const hash = createHash("sha256").update(baseGameSlug + "/" + id.toLowerCase()).digest("hex").slice(0, 32);
          add({ slug: "external-local-" + hash, title: name.trim().slice(0, 256), dir: folder, baseGameSlug });
        } else if (kind === "stardew valley" && depth < 2) await inspect(folder, depth + 1);
      }
    }
    await inspect(modRoot, 0);
  }
  return [...found.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}
module.exports = { discoverInstalledMods };
