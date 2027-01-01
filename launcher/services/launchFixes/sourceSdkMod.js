"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { steamAppState } = require("../steamPrerequisites");
const SDK = "243750";

// Inventory the mod's own marker. Steam and the SDK can be shared by many
// mods, so neither executable may become the installed game or uninstall target.
function isModMarker(file) {
  return /[\\/]steamapps[\\/]sourcemods[\\/][^\\/]+[\\/]gameinfo\.txt$/i.test(file || "");
}

function regular(file) {
  try { return fs.lstatSync(file).isFile(); } catch { return false; }
}

function inspectMod(folder, { steamRoot, platform = process.platform }) {
  if (typeof folder !== "string" || !/^[a-z][a-z0-9_]{0,47}$/.test(folder) ||
      !steamRoot || !path.isAbsolute(steamRoot) || !["win32", "linux"].includes(platform)) return null;
  const dir = path.join(steamRoot, "steamapps", "sourcemods", folder);
  const marker = path.join(dir, "gameinfo.txt");
  const client = path.join(dir, "bin", platform === "win32" ? "client.dll" : "client.so");
  try {
    if (!regular(marker) || !regular(client) || fs.statSync(marker).size > 256 * 1024) return null;
    const info = fs.readFileSync(marker, "utf8").replace(/\/\/[^\r\n]*/g, "");
    if (!/^\s*"?SteamAppId"?[ \t]+"?243750"?\s*$/im.test(info)) return null;
    return marker;
  } catch { return null; }
}

function launchPlan(fixes, file, options) {
  const folder = fixes?.sourceSdk2013Mod;
  if (!folder) {
    if (isModMarker(file)) throw Error("This mod no longer has a PlayBound launch recipe. Launch it from Steam.");
    return null;
  }
  const { steamRoot, libraryRoots, platform = process.platform } = options;
  const marker = inspectMod(folder, options);
  if (!marker) throw Error("Install the mod in Steam’s sourcemods folder on the same drive as Steam, then restart Steam.");
  const windows = platform === "win32";
  const steam = path.join(steamRoot, windows ? "steam.exe" : "steam.sh");
  if (!regular(steam)) throw Error("Install the Steam desktop client to play this mod.");
  const sdk = steamAppState(SDK, libraryRoots);
  const image = windows ? "hl2.exe" : "hl2_linux";
  if (!sdk.installed || !regular(path.join(sdk.contentDir, image))) {
    throw Error("Install Source SDK Base 2013 Multiplayer in Steam’s Tools library first.");
  }
  if (!/"BetaKey"\s+"previous2021"/i.test(fs.readFileSync(sdk.manifest, "utf8"))) {
    throw Error("In Steam, open Source SDK Base 2013 Multiplayer → Properties → Betas. Select previous2021, let it update and restart Steam.");
  }
  // A fixed SDK and a validated directory only. The party chooses a server
  // in the game's browser. Don't accept arbitrary Steam commands or URLs.
  return { steam, image, args: ["-applaunch", SDK, "-game", path.dirname(marker),
    ...(windows ? [] : ["-steam", "-steam"])] };
}

module.exports = { inspectMod, isModMarker, launchPlan };
