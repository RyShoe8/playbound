"use strict";
const path = require("node:path").win32;
const fs = require("node:fs");

// Game Centre can be present with either game, both games, or neither.
function gameCentre(env = process.env, io = fs) {
  const roots = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,"Programs")];
  for (const root of roots) {
    if (!root || !/^[A-Z]:\\/i.test(root)) continue;
    for (const folder of ["Totem Arts Launcher","TotemArts Launcher","totem-arts-launcher"]) {
      const exe = path.join(root,folder, (folder === "totem-arts-launcher" ? "Totem Arts Launcher" : folder) + ".exe");
      try {
        if (io.lstatSync(exe).isFile() && io.realpathSync(exe).toLowerCase() === exe.toLowerCase()) return exe;
      } catch { /* Try the next vendor installation. */ }
    }
  }
  return null;
}

function isFirestormClient(exe) {
  if (!exe) return false;
  const file = path.normalize(exe);
  if (path.basename(file).toLowerCase() === "firestorm.exe") return true;
  return /(?:^|\\)Firestorm\\Binaries\\Win64\\UDK\.exe$/i.test(file);
}

module.exports = { gameCentre, isFirestormClient };
