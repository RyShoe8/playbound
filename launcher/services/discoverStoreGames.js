"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

async function readManifest(file) {
  if ((await fs.stat(file)).size > 2 * 1024 * 1024) return null;
  return JSON.parse(await fs.readFile(file, "utf8"));
}
async function localExe(dir, relative) {
  if (!path.isAbsolute(dir) || !relative || path.isAbsolute(relative) || !/\.exe$/i.test(relative)) return null;
  const realDir = await fs.realpath(dir);
  const exe = await fs.realpath(path.resolve(realDir, relative));
  const child = path.relative(realDir, exe);
  if (!child || child.startsWith("..") || path.isAbsolute(child) || !(await fs.stat(exe)).isFile()) return null;
  return exe;
}
async function discoverEpicGames(manifests) {
  const games = [];
  for (const name of await fs.readdir(manifests).catch(() => [])) {
    if (!name.endsWith(".item")) continue;
    try {
      const item = await readManifest(path.join(manifests, name));
      if (!item || item.bIsIncompleteInstall || !item.DisplayName || !/^[a-z0-9_-]+$/i.test(item.CatalogItemId || "") ||
          !item.AppCategories?.includes("games") || (item.MainGameAppName && item.MainGameAppName !== item.AppName)) continue;
      const exe = await localExe(item.InstallLocation, item.LaunchExecutable);
      if (exe) games.push({ slug: "custom-epic-" + item.CatalogItemId, title: item.DisplayName, exe, dir: item.InstallLocation,
        provider:"Epic", store:"epic", storeId:item.AppName, storeItemId:item.CatalogItemId, storeNamespace:item.CatalogNamespace });
    } catch { /* Stale installation or incomplete manifest. */ }
  }
  return games;
}
async function discoverGogGames(roots, wanted) {
  const games = [];
  for (const root of roots) {
    for (const folder of await fs.readdir(root, { withFileTypes: true }).catch(() => [])) {
      if (!folder.isDirectory()) continue;
      const dir = path.join(root, folder.name);
      for (const name of await fs.readdir(dir).catch(() => [])) {
        const id = /^goggame-(\d+)\.info$/i.exec(name)?.[1];
        if (!id || (wanted && !wanted.has(id))) continue;
        try {
          const item = await readManifest(path.join(dir, name));
          if (String(item?.gameId) !== id || !item.name || (item.rootGameId && String(item.rootGameId) !== id)) continue;
          const task = item.playTasks?.find(task => task.isPrimary && task.type === "FileTask" && !task.arguments);
          const exe = task && await localExe(dir, task.path);
          if (exe) games.push({ slug: "custom-gog-" + id, title: item.name, dir, exe, provider: "GOG" });
        } catch { /* Stale installation or incomplete manifest. */ }
      }
    }
  }
  return games;
}
async function registeredSteamRoot() {
  const execFile = require("node:util").promisify(require("node:child_process").execFile);
  try {
    const {stdout} = await execFile("reg.exe", ["query","HKCU\\Software\\Valve\\Steam","/v","SteamPath"],{timeout:3000,windowsHide:true});
    const value = /SteamPath\s+REG_SZ\s+(.+)/i.exec(stdout)?.[1].trim();
    return value && path.isAbsolute(value) ? value : null;
  } catch { return null; }
}

async function windowsStoreRoots() {
  const { promisify } = require("node:util");
  const execFile = promisify(require("node:child_process").execFile);
  try {
    const result = await execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object -ExpandProperty DeviceID"],
      {windowsHide:true, timeout:8000});
    return result.stdout.split(/\s+/).filter(drive => /^[A-Z]:$/i.test(drive)).map(drive => drive + "/");
  } catch { return [path.parse(process.env.SystemRoot || "C:/Windows").root]; }
}

// Registered installs can live outside the storefront's default library folder.
// A store-owned game folder and a real, contained launch target are both required.
async function discoverRegisteredGames(rows) {
  const games = [];
  for (const row of rows) {
    const dir = String(row.InstallLocation || "").trim().replace(/^"|"$/g, "");
    const icon = String(row.DisplayIcon || "").replace(/,\s*-?\d+$/, "").trim().replace(/^"|"$/g, "");
    if (!path.isAbsolute(dir) || !path.isAbsolute(icon) || !row.DisplayName) continue;
    const normalized = dir.split(path.sep).join("/").toLowerCase();
    const store = [["/ubisoft game launcher/games/", "Ubisoft"], ["/ea games/", "EA"], ["/origin games/", "EA"],
      ["/riot games/", "Riot"], ["/rockstar games/", "Rockstar"],
      ["/amazon games/library/", "Amazon"], ["/legacy games/", "Legacy Games"], ["/humble games collection/", "Humble"],
      ["/game jolt games/", "Game Jolt"], ["/gog games/", "GOG"], ["/epic games/", "Epic"],
      ["/xboxgames/", "Xbox"], ["/itch/apps/", "itch.io"]].find(([segment]) => normalized.includes(segment))?.[1]
      || (await fs.stat(path.join(dir,".build.info")).catch(() => null) ? "Battle.net" : null);
    if (!store || /unins|setup|launcherhelper|crashhandler|updater|bootstrapper|redist|service/i.test(path.basename(icon)) ||
      /^(?:Riot Client|Rockstar Games Launcher|Epic Games Launcher|GOG GALAXY|Ubisoft Connect|EA app|Amazon Games|Battle\.net)$/i.test(row.DisplayName)) continue;
    try {
      const exe = await localExe(dir,path.relative(dir,icon));
      if (!exe) continue;
      const id = require("node:crypto").createHash("sha256").update(exe.toLowerCase()).digest("hex").slice(0,32);
      games.push({slug:"custom-folder-" + id, title:row.DisplayName, exe, dir, provider:store, review:true});
    } catch { /* Unavailable registry target. */ }
  }
  return games;
}
// Game Pass PC installs expose a MicrosoftGame.config inside the per-game Content folder.
// Read only its declared launch executable. Other executables in that directory can be installers.
async function discoverXboxGames(drives) {
  const games = [];
  for (const drive of drives) {
    const root = path.join(drive, "XboxGames");
    for (const entry of await fs.readdir(root, {withFileTypes:true}).catch(() => [])) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(root,entry.name,"Content");
      const config = path.join(dir,"MicrosoftGame.config");
      try {
        if ((await fs.stat(config)).size > 1024*1024) continue;
        const xml = await fs.readFile(config,"utf8");
        const identity = /<Identity\b[^>]*\bName="([a-z0-9.-]+)"/i.exec(xml)?.[1];
        const target = /<Executable\b[^>]*\bName="([^"]+\.exe)"/i.exec(xml)?.[1];
        if (!identity || !target) continue;
        const exe = await localExe(dir,target);
        if (exe) games.push({slug:"custom-xbox-" + identity.toLowerCase().replaceAll(".","_"),title:entry.name,dir,exe,provider:"Xbox",review:true});
      } catch { /* Restricted and incomplete installs can be added through their store. */ }
    }
  }
  return games;
}
module.exports = { discoverEpicGames, discoverGogGames, discoverRegisteredGames, discoverXboxGames, windowsStoreRoots, registeredSteamRoot };
