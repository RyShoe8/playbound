"use strict";

const fs = require("node:fs");
const path = require("node:path");

function safeDataPath(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 240 &&
    (value === "." || value.split("/").every(part => part && part !== "." && part !== ".." &&
      !/[\\<>:"|?*\x00-\x1f]/.test(part) && !/[. ]$/.test(part)));
}

function validateLaunchConfig(value) {
  if (value == null) return null;
  if (typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !["kind", "dataPath", "args", "runtimeByPlatform"].includes(key)) ||
      value.kind !== "base-game" || !safeDataPath(value.dataPath) ||
      !Array.isArray(value.args) || value.args.length < 1 || value.args.length > 32 ||
      !value.args.includes("{dataDir}") || value.args.some(arg => typeof arg !== "string" ||
        arg.length === 0 || arg.length > 1024 || /[\x00-\x1f]/.test(arg) || (arg !== "{dataDir}" && /[{}]/.test(arg)))) {
    throw new Error("Invalid mod launchConfig: expected base-game, a safe relative dataPath, and args containing {dataDir}.");
  }
  const runtimeByPlatform = value.runtimeByPlatform;
  if (runtimeByPlatform !== undefined && (!runtimeByPlatform || typeof runtimeByPlatform !== "object" ||
      Array.isArray(runtimeByPlatform) || Object.keys(runtimeByPlatform).some(key => !["darwin", "win32", "linux"].includes(key)))) {
    throw new Error("Invalid mod runtime platform map");
  }
  const runtimes = {};
  for (const [platform, runtime] of Object.entries(runtimeByPlatform || {})) runtimes[platform] = validateRuntime(runtime, platform);
  return { kind: "base-game", dataPath: value.dataPath, args: [...value.args],
    ...(runtimeByPlatform !== undefined ? { runtimeByPlatform: runtimes } : {}) };
}

function validateRuntime(value, platform) {
  let url;
  try { url = new URL(value?.url); } catch { throw new Error("Invalid mod runtime URL"); }
  if (!value || Object.keys(value).some(key => !["url", "archive", "sha256", "exeHint"].includes(key)) ||
      url.protocol !== "https:" || url.username || url.password || url.hash || value.url.length > 2048 ||
      !["zip", "dmg"].includes(value.archive) || (value.archive === "dmg" && platform !== "darwin") ||
      typeof value.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(value.sha256) ||
      !safeDataPath(value.exeHint) || value.exeHint === "." || value.exeHint.includes("/")) {
    throw new Error("Invalid mod runtime descriptor");
  }
  return { url: value.url, archive: value.archive, sha256: value.sha256, exeHint: value.exeHint };
}

function resolveModLaunch(info, platform = process.platform) {
  const config = validateLaunchConfig(info.launchConfig);
  if (!config) return null;
  if (!info.baseGameSlug) throw new Error("Mod has no base game to launch");
  if (!info.dir) throw new Error("Mod data folder is missing. Reinstall the mod.");
  let root, dataDir;
  try {
    root = fs.realpathSync(info.dir);
    dataDir = fs.realpathSync(path.resolve(root, config.dataPath));
  } catch {
    throw new Error("Mod data folder is missing. Reinstall the mod.");
  }
  const relative = path.relative(root, dataDir);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("Mod data folder escapes the installed mod directory.");
  }
  if (!fs.statSync(dataDir).isDirectory() || fs.readdirSync(dataDir).length === 0) {
    throw new Error("Mod data folder is missing or empty. Reinstall the mod.");
  }
  return { args: config.args.map(arg => arg === "{dataDir}" ? dataDir : arg),
    ...(config.runtimeByPlatform?.[platform] ? { runtime: config.runtimeByPlatform[platform] } : {}) };
}

// Successful catalog reads are authoritative, including removal. Offline reads
// leave the last persisted value alone; no bundled recipe is consulted.
function refreshLaunchConfig(info, install) {
  const launchConfig = validateLaunchConfig(install.launchConfig);
  if (launchConfig && !install.baseGameSlug) throw new Error("Mod has no base game to launch");
  return { ...info, launchConfig, ...(launchConfig ? { baseGameSlug: install.baseGameSlug } : {}) };
}

module.exports = { validateLaunchConfig, validateRuntime, resolveModLaunch, refreshLaunchConfig };
