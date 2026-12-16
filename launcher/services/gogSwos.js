"use strict";

const fs = require("node:fs");
const path = require("node:path");

// The GOG primary task can point at a shared DOSBox binary. Without both
// title-specific configs it opens a command prompt instead of the game.
function resolveSwos(recorded) {
  if (!recorded || !/^(dosbox|english)\.exe$/i.test(path.basename(recorded))) return null;
  const dir = path.dirname(recorded);
  const root = /^dosbox$/i.test(path.basename(dir)) ? path.dirname(dir) : dir;
  const file = name => {
    try { return fs.statSync(name).isFile(); } catch { return false; }
  };
  const binary = [path.join(root, "DOSBOX", "DOSBox.exe"), path.join(root, "DOSBox.exe")].find(file);
  const configs = ["dosbox_SWOS.conf", "dosbox_SWOS_single.conf"].map(name => path.join(root, name));
  if (!binary || !configs.every(file)) {
    throw new Error("Locate the GOG installation of Sensible World of Soccer 96/97. If DOSBox or the SWOS configuration files are missing, repair the game in GOG first.");
  }
  return { binary, cwd: root, args: [...configs.flatMap(name => ["-conf", name]), "-noconsole", "-c", "exit"] };
}
module.exports = { resolveSwos };
