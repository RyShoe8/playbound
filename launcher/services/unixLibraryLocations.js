"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

function unixLibraryLocations(home, platform, env = process.env) {
  const mac = platform === "darwin";
  const data = path.isAbsolute(env.XDG_DATA_HOME || "") ? env.XDG_DATA_HOME : path.join(home, ".local/share");
  const config = path.isAbsolute(env.XDG_CONFIG_HOME || "") ? env.XDG_CONFIG_HOME : path.join(home, ".config");
  const support = path.join(home, "Library/Application Support");
  const flatpak = path.join(home, ".var/app");
  const itch = path.join(mac ? support : config, "itch/apps");
  const gameFolders = [
    "Games", "GOG Games", "Games/Heroic", "Games/Legendary",
  ].map(name => path.join(home, name));
  gameFolders.push(itch);
  if (mac) {
    gameFolders.push("/Applications/Games", path.join(home, "Applications/Games"), "/Applications/GOG Games", "/Users/Shared/Epic Games", path.join(home,"Applications/GOG Games"));
  } else {
    gameFolders.push(path.join(data,"itch/apps"),path.join(flatpak,"io.itch.itch/config/itch/apps"));
  }
  const heroic = mac ? [path.join(support,"heroic"),path.join(config,"heroic")] :
    [path.join(config,"heroic"),path.join(flatpak,"com.heroicgameslauncher.hgl/config/heroic")];
  const manifests = [];
  for (const root of heroic) {
    manifests.push(path.join(root,"legendaryConfig/legendary/installed.json"),path.join(root,"gog_store/installed.json"),path.join(root,"nile_config/installed.json"));
  }
  manifests.push(path.join(config,"legendary/installed.json"));
  if (!mac) manifests.push(path.join(flatpak,"com.heroicgameslauncher.hgl/config/legendary/installed.json"));
  const steam = mac ? [path.join(support,"Steam")] : [
    path.join(data,"Steam"),path.join(home,".steam/root"),path.join(home,".steam/steam"),
    path.join(home,".steam/debian-installation"),path.join(flatpak,"com.valvesoftware.Steam/.local/share/Steam"),
    path.join(home,"snap/steam/common/.local/share/Steam"),
  ];
  return {gameFolders, manifests, steam};
}

async function directories(root) {
  return (await fs.readdir(root,{withFileTypes:true}).catch(() => []))
    .filter(entry => entry.isDirectory() && !entry.name.startsWith("."))
    .map(entry => path.join(root,entry.name));
}

// Restrict removable-drive probing to conventional library names at the mount point.
async function mountedVolumes(home, platform) {
  const user = path.basename(home);
  const parents = platform === "darwin" ? ["/Volumes"] : [path.join("/run/media",user),path.join("/media",user)];
  return (await Promise.all(parents.map(directories))).flat();
}

async function declaredInstallDirs(files) {
  const dirs = new Set();
  for (const file of files) {
    try {
      if ((await fs.stat(file)).size > 8 * 1024 * 1024) continue;
      const data = JSON.parse(await fs.readFile(file,"utf8"));
      for (const game of Object.values(data?.installed || data || {})) {
        const dir = game?.install_path;
        if (typeof dir === "string" && path.isAbsolute(dir) && path.normalize(dir) !== path.parse(dir).root) dirs.add(dir);
      }
    } catch { /* Missing or partially written index. */ }
  }
  return dirs;
}

// Probe only directly inside a game folder. Never follow arbitrary shortcuts or descend into prefixes.
async function discoverUnixFolders(home, platform, locations = unixLibraryLocations(home,platform), mounted) {
  const candidates = new Map();
  const {createHash} = require("node:crypto");
  const volumes = mounted || await mountedVolumes(home, platform);
  const names = ["Games", "GOG Games", "Heroic", "Games/Heroic", "itch/apps"];
  if (platform === "darwin") names.push("Applications/Games", "Applications/GOG Games");
  const roots = new Set([...locations.gameFolders, ...volumes.flatMap(volume => names.map(name => path.join(volume, name)))]);
  const declared = await declaredInstallDirs(locations.manifests);
  const dirs = new Set(declared);
  const add = (exe, title, dir) => {
    const id = createHash("sha256").update(exe).digest("hex").slice(0, 32);
    candidates.set(exe, {slug: "custom-folder-" + id, title, exe, dir, provider: "Local", review: true});
  };
  for (const root of roots) {
    for (const entry of await fs.readdir(root, {withFileTypes: true}).catch(() => [])) {
      if (entry.name.startsWith(".")) continue;
      const file = path.join(root, entry.name);
      if (entry.isDirectory()) dirs.add(file);
      else if (platform === "linux" && entry.isFile() && /\.AppImage$/i.test(entry.name) &&
          ((await fs.stat(file).catch(() => null))?.mode & 0o111)) {
        add(file, path.parse(file).name, root);
      }
    }
  }
  for (const dir of dirs) {
    if (["downloads","prefixes","wine","tools","runners","compatdata","windows","drive_c"].includes(path.basename(dir).toLowerCase())) continue;
    const title = path.basename(dir);
    if (/uninstall|installer|helper|crashreport/i.test(title)) continue;
    const entries = await fs.readdir(dir,{withFileTypes:true}).catch(() => []);
    if (platform === "darwin" && dir.endsWith(".app")) {
      if ((await fs.stat(path.join(dir,"Contents/Info.plist")).catch(() => null))?.isFile()) add(dir, path.basename(dir, ".app"), dir);
      continue;
    }
    const key = name => name.toLowerCase().replace(/[^a-z0-9]/g,"");
    for (const entry of entries) {
      const exe = path.join(dir,entry.name);
      if (platform === "darwin") {
        if (entry.isDirectory() && entry.name.endsWith(".app") &&
            !/uninstall|installer|helper|crashreport/i.test(entry.name) &&
            (await fs.stat(path.join(exe,"Contents/Info.plist")).catch(() => null))?.isFile()) add(exe, path.basename(exe, ".app"), dir);
      } else if (entry.isFile() && (/\.AppImage$/i.test(entry.name) || key(entry.name) === key(title) ||
          (entry.name === "start.sh" && entries.some(item => item.name === "gameinfo")))) {
        if ((await fs.stat(exe).catch(() => null))?.mode & 0o111) add(exe, title, dir);
      }
    }
  }
  return [...candidates.values()];
}
module.exports = { unixLibraryLocations, mountedVolumes, declaredInstallDirs, discoverUnixFolders };
