"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");

// Match a launched executable against the product's primary play task.
// Never execute a manifest command or use a process basename alone.
async function primaryTask(product, executable) {
  if (typeof product !== "string" || !/^\d{8,12}$/.test(product) ||
      typeof executable !== "string" || !path.isAbsolute(executable) || !/\.exe$/i.test(executable) ||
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
      if (path.resolve(root, ...task.path.split(/[\\/]/)).toLowerCase() !== actual.toLowerCase()) return false;
      if (task.arguments != null && typeof task.arguments !== "string") return false;
      return { root, actual, arguments: (task.arguments || "").trim() };
    }
  } catch { /* Missing or malformed local metadata is not evidence of play. */ }
  return false;
}

// Interpret just the standard two-config layout. Do not pass arbitrary
// manifest flags, command strings or filenames to DOSBox.
async function configPair(task) {
  if (!task || !/^dosbox\.exe$/i.test(path.basename(task.actual))) return null;
  const dir = path.dirname(task.actual);
  if (path.dirname(dir) !== task.root || !/^dosbox$/i.test(path.basename(dir))) return null;
  const parsed = /^-conf\s+(?:"([^"]+)"|(\S+))\s+-conf\s+(?:"([^"]+)"|(\S+))(\s+-noconsole)?(\s+-c\s+(?:"exit"|exit))?$/i.exec(task.arguments);
  if (!parsed) return null;
  const configs = [parsed[1] || parsed[2], parsed[3] || parsed[4]].map(value =>
    path.resolve(dir, value.replace(/[\\/]/g, path.sep)));
  const [base, single] = configs.map(file => path.basename(file));
  if (!/^dosbox[_a-z0-9-]+\.conf$/i.test(base) ||
      single.toLowerCase() !== base.slice(0, -5).toLowerCase() + "_single.conf") return null;
  for (const file of configs) {
    if (path.relative(task.root, path.dirname(file)) !== "") return null;
    const stat = await fs.lstat(file).catch(() => null);
    if (!stat?.isFile() || stat.nlink !== 1 || !stat.size || stat.size > 1024 * 1024) return null;
  }
  const args = ["-conf", configs[0], "-conf", configs[1]];
  if (parsed[5]) args.push("-noconsole");
  if (parsed[6]) args.push("-c", "exit");
  return args;
}

async function gogDosBoxArgs(product, executable, { fixes, platform = process.platform, edition, custom, store, mod, join, args }) {
  if (platform !== "win32" || fixes?.gogDosBox !== true || !product || custom || mod || join ||
      (edition && edition !== "official") || (store && store !== "gog") || !Array.isArray(args) || args.length) return null;
  if (typeof executable !== "string" || !/^dosbox\.exe$/i.test(path.basename(executable))) return null;
  return configPair(await primaryTask(product, executable));
}

async function verifiedGogLaunch(product, executable, args) {
  if (!Array.isArray(args) || args.some(a => typeof a !== "string")) return false;
  const task = await primaryTask(product, executable);
  if (!task) return false;
  if (/^dosbox\.exe$/i.test(path.basename(task.actual))) {
    const expected = await configPair(task);
    if (expected || /^-conf\b/i.test(task.arguments)) {
      return !!expected && expected.length === args.length && expected.every((v, i) => v === args[i]);
    }
  }
  if (/(?:dosbox[^/\\]*|retroarch|scummvm)\.exe$/i.test(task.actual) && !task.arguments) return false;
  return task.arguments === args.join(" ").trim();
}

module.exports = { verifiedGogLaunch, gogDosBoxArgs };
