"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");

// Match a launched executable against the product's primary play task.
// Never execute a manifest command or use a process basename alone.
async function verifiedGogLaunch(product, executable, args) {
  if (typeof product !== "string" || !/^\d{8,12}$/.test(product) ||
      !path.isAbsolute(executable) || !/\.exe$/i.test(executable) ||
      /(?:setup|unins\d*|launcher|updater|config|galaxyclient|explorer|powershell|cmd)\.exe$/i.test(path.basename(executable))) return false;
  try {
    const actual = await fs.realpath(executable);
    if (!(await fs.stat(actual)).isFile()) return false;
    let root = path.dirname(actual);
    for (let i = 0; i < 3 && root !== path.dirname(root); i++, root = path.dirname(root)) {
      const file = path.join(root, "goggame-" + product + ".info");
      const stat = await fs.lstat(file).catch(() => null);
      if (!stat) continue;
      if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return false;
      const info = JSON.parse((await fs.readFile(file, "utf8")).replace(/^\uFEFF/, ""));
      if (String(info.gameId) !== product || (info.rootGameId && String(info.rootGameId) !== product)) return false;
      const tasks = info.playTasks.filter(t => t.isPrimary === true && t.type === "FileTask");
      if (tasks.length !== 1) return false;
      const task = tasks[0];
      if (typeof task.path !== "string" || path.isAbsolute(task.path) ||
          task.path.split(/[\\/]/).includes("..") || task.path.includes(":")) return false;
      if (path.resolve(root, task.path).toLowerCase() !== actual.toLowerCase()) return false;
      // DOSBox and other shared runtimes require the game's arguments too.
      if (/(?:dosbox[^/\\]*|retroarch|scummvm)\.exe$/i.test(actual) && !task.arguments) return false;
      return (task.arguments || "").trim() === args.join(" ").trim();
    }
  } catch { /* Missing or malformed local metadata is not evidence of play. */ }
  return false;
}
module.exports = { verifiedGogLaunch };
