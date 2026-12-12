"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const execFile = promisify(require("node:child_process").execFile);
const { createHash } = require("node:crypto");
const localId = exe => "custom-local-" + createHash("sha256").update(exe).digest("hex").slice(0,32);

async function discoverLinuxGames(home, env = process.env) {
  const roots = [...new Set([env.XDG_DATA_HOME || path.join(home, ".local/share"),
    ...(env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":"),
    path.join(home, ".local/share/flatpak/exports/share"), "/var/lib/flatpak/exports/share", "/var/lib/snapd/desktop"])];
  const games = new Map();
  const seen = new Set();
  for (const root of roots.filter(root => path.isAbsolute(root))) {
    const dir = path.join(root, "applications");
    for (const name of await fs.readdir(dir).catch(() => [])) {
      if (!name.endsWith(".desktop") || seen.has(name)) continue;
      seen.add(name);
      try {
        const file = path.join(dir, name);
        if ((await fs.stat(file)).size > 512 * 1024) continue;
        const text = (await fs.readFile(file,"utf8")).split(/^\[Desktop Entry\]\s*$/m)[1]?.split(/^\[/m)[0];
        if (!text) continue;
        const entry = Object.fromEntries([...text.matchAll(/^([A-Za-z-]+)=(.*)$/gm)].map(m => [m[1],m[2].trim()]));
        if (entry.Type !== "Application" || !entry.Name || entry.Hidden === "true" || entry.NoDisplay === "true" ||
            !entry.Categories?.split(";").includes("Game") || /^(?:steam|lutris|heroic|retroarch|bottles)$/i.test(entry.Name)) continue;
        const flatpak = entry["X-Flatpak"];
        let game;
        if (flatpak && /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+){2,}$/.test(flatpak) && name === flatpak + ".desktop" && /(?:^|\/)flatpak\/exports\/share$/.test(root)) {
          game = { slug: "custom-flatpak-" + flatpak.toLowerCase().replaceAll(".", "_"), title: entry.Name, exe: file, dir, flatpakId: flatpak, provider:"Flatpak" };
        } else if (/^(?:\/[\w.+/-]+|[\w.+-]+)(?: %[fFuU])?$/.test(entry.Exec || "")) {
          const token = entry.Exec.split(" ")[0];
          for (const bin of path.isAbsolute(token) ? [token] : ["/usr/games","/usr/local/games","/usr/bin","/usr/local/bin"].map(d => path.join(d, token))) {
            if (!(await fs.stat(bin).catch(() => null))?.isFile()) continue;
            await fs.access(bin, 1);
            game = { slug: localId(bin), exe: bin, dir:path.dirname(bin), provider:"Linux", title:entry.Name };
            break;
          }
        }
        if (game) games.set(game.slug,game);
      } catch { /* An uninstalled app may leave a stale menu entry. */ }
    }
  }
  return [...games.values()];
}

async function discoverMacGames(home, extraRoots = []) {
  const games = [];
  for (const root of ["/Applications", path.join(home,"Applications"), ...extraRoots]) {
    for (const name of await fs.readdir(root).catch(() => [])) {
      if (!name.endsWith(".app")) continue;
      const exe = path.join(root,name);
      try {
        const { stdout } = await execFile("/usr/bin/plutil", ["-convert","json","-o","-", path.join(exe,"Contents/Info.plist")], {timeout:2000, maxBuffer:2*1024*1024});
        const info = JSON.parse(stdout);
        if (!/^public\.app-category\.(?:games|[a-z-]+-games)$/.test(info.LSApplicationCategoryType)) continue;
        games.push({slug:localId(exe), exe, dir:exe, title:info.CFBundleDisplayName || info.CFBundleName || path.basename(name,".app"), provider:"macOS"});
      } catch { /* Unreadable or incomplete app. */ }
    }
  }
  return games;
}
module.exports = { discoverLinuxGames, discoverMacGames };
