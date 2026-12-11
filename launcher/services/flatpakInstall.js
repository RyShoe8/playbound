"use strict";

const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const execute = promisify(execFile);
const MARKER = ".playbound-flatpak.json";
const WRAPPER = "playbound-flatpak.sh";
const validId = value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_-]*){2,}$/.test(value);

async function available({ signal, run = execute } = {}) {
  try {
    await run("flatpak", ["--version"], { signal, timeout: 15_000, windowsHide: true, maxBuffer: 4096 });
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

/** Only the official Flathub app reference shape opts into package management. */
function flatpakAppId(url, platform = process.platform) {
  if (platform !== "linux") return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.hostname !== "dl.flathub.org" || u.port || u.username || u.password || u.search || u.hash) return null;
    const id = /^\/repo\/appstream\/([^/]+)\.flatpakref$/.exec(u.pathname)?.[1];
    return validId(id) ? id : null;
  } catch { return null; }
}

async function command(args, { signal, run = execute, timeout = 30 * 60_000 } = {}) {
  try {
    return await run("flatpak", args, { signal, timeout, maxBuffer: 1024 * 1024, windowsHide: true, env: { ...process.env, LC_ALL: "C" } });
  } catch (error) {
    if (error.code === "ENOENT") throw new Error("Flatpak is required for this Linux install. Install Flatpak using your distribution's software manager, then try Install again.", { cause: error });
    throw error;
  }
}

async function installed(appId, scope, options) {
  if (!validId(appId) || !["user", "system"].includes(scope)) throw new Error("Invalid Flatpak installation identity");
  try {
    const result = await command(["info", `--${scope}`, "--show-ref", appId], { ...options, timeout: 15_000 });
    return String(result.stdout).trim().startsWith(`app/${appId}/`);
  } catch (error) {
    // A normal missing-app exit is distinct from a missing executable, aborted
    // request, timeout or broken host installation; those must reach the UI.
    if (error.code === 1 && /not installed/i.test(String(error.stderr))) return false;
    throw error;
  }
}

function record(dir) {
  try {
    const file = path.join(dir, MARKER);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) return null;
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    if (value.version !== 1 || !validId(value.appId) || !["user", "system"].includes(value.scope) || typeof value.owned !== "boolean") return null;
    if (!Array.isArray(value.persistent) || value.persistent.some(p => typeof p !== "string") || typeof value.customSaveRoots !== "boolean") return null;
    if (value.owned && value.scope !== "user") return null;
    return value;
  } catch { return null; }
}

async function install(url, dir, options = {}) {
  const appId = flatpakAppId(url, options.platform || process.platform);
  if (!appId) throw new Error("Unsupported Flatpak source");
  const previous = record(dir);
  let scope = "user";
  let owned = previous?.appId === appId && previous.scope === scope && previous.owned;
  if (!(await installed(appId, scope, options))) {
    if (await installed(appId, "system", options)) { scope = "system"; owned = false; }
    else {
      await command(["install", "--user", "--noninteractive", "--assumeyes", "--from", url], options);
      if (!(await installed(appId, scope, options))) throw new Error("Flatpak finished without installing the requested game. Try Install again.");
      owned = true;
    }
  }
  const metadata = await command(["info", `--${scope}`, "--show-permissions", appId], { ...options, timeout: 15_000 });
  const context = /^\[Context\]\s*\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(String(metadata.stdout))?.[1] || "";
  const persistent = (/^persistent=(.*)$/m.exec(context)?.[1] || "").split(";").filter(p =>
    p && p.length < 200 && !p.includes("\\") && p.split("/").every(part => part && part !== "." && part !== "..") && !p.includes("\0")
  ).slice(0, 10);
  const customSaveRoots = /^(?:HOME|XDG_CONFIG_HOME|XDG_DATA_HOME)=/m.test(String(metadata.stdout)) ||
    (/^filesystems=(.*)$/m.exec(context)?.[1] || "").split(";").some(p => /^(?:home|host|~)(?::[^;]*)?$/.test(p.trim()));
  const value = { version: 1, appId, scope, owned: Boolean(owned), persistent, customSaveRoots };
  await fs.promises.mkdir(dir, { recursive: true });
  const exe = path.join(dir, WRAPPER);
  for (const file of [exe, path.join(dir, MARKER)]) {
    try { if (fs.lstatSync(file).isSymbolicLink()) throw new Error("Refusing a linked Flatpak registration file"); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  // The ID and scope are restricted tokens. Forward game/party arguments as
  // separate arguments; never interpolate game arguments into shell source.
  await fs.promises.writeFile(exe, `#!/bin/sh\nexec flatpak run --${scope} ${appId} "$@"\n`, { mode: 0o755 });
  await fs.promises.chmod(exe, 0o755);
  await fs.promises.writeFile(path.join(dir, MARKER), JSON.stringify(value));
  return { exe, dir, version: "flatpak" };
}

async function preflight(dir, options = {}) {
  const value = record(dir);
  if (!value) throw new Error("The Flatpak game registration is missing. Use Install again to reconnect it.");
  if (!(await installed(value.appId, value.scope, options))) throw new Error("This game was removed from Flatpak. Use Install again to restore it; your saved data is kept separately.");
}

async function uninstall(dir, options = {}) {
  const value = record(dir);
  if (!value) throw new Error("The Flatpak installation record is invalid; game files were left unchanged.");
  if (!value.owned) return; // Existing user/system installations belong to the player.
  for (const otherDir of options.retainedDirs || []) {
    if (path.resolve(otherDir) === path.resolve(dir)) continue;
    const other = record(otherDir);
    if (other?.appId === value.appId && other.scope === value.scope) {
      // Another edition/game still uses this package. Transfer responsibility
      // so the last PlayBound-created registration can uninstall it later.
      await fs.promises.writeFile(path.join(otherDir, MARKER), JSON.stringify({ ...other, owned: true }));
      return;
    }
  }
  if (await installed(value.appId, value.scope, options)) {
    await command(["uninstall", "--user", "--noninteractive", "--assumeyes", "--app", value.appId], options);
    if (await installed(value.appId, value.scope, options)) throw new Error("Flatpak did not remove the game; its PlayBound entry was kept.");
  }
  // Never remove ~/.var/app, use --delete-data, or remove shared runtimes.
}

/** Only remap documented sandbox roots; never restore a Flatpak save into a native copy. */
function saveFixes(fixes, value, home) {
  const result = { ...fixes, saves: { linux: false } };
  const rule = fixes?.saves?.linux;
  if (!value || value.customSaveRoots || !validId(value.appId) || !rule || !home) return result;
  const root = path.join(home, ".var", "app", value.appId);
  const map = raw => {
    if (typeof raw !== "string") return null;
    for (const item of value.persistent || []) {
      if (!item || item.split("/").some(p => !p || p === "." || p === "..") || /[\\\0]/.test(item)) continue;
      const token = `%HOME%/${item}`;
      if (raw === token || raw.startsWith(token + "/")) return path.join(root, raw.slice("%HOME%/".length));
    }
    for (const [token, folder] of [["%XDG_CONFIG_HOME%", "config"], ["%XDG_DATA_HOME%", "data"], ["%HOME%/.config", "config"], ["%HOME%/.local/share", "data"]]) {
      if (raw.startsWith(token + "/")) return path.join(root, folder, raw.slice(token.length + 1));
    }
    return null;
  };
  const directory = map(typeof rule.path === "string" ? rule.path : rule.path?.directory);
  if (!directory || !path.resolve(directory).startsWith(path.resolve(root) + path.sep)) return result;
  const { fallbackPath: _fallback, ...safeRule } = rule;
  result.saves.linux = { ...safeRule, path: typeof rule.path === "string" ? directory : { ...rule.path, directory } };
  return result;
}

module.exports = { available, flatpakAppId, install, preflight, uninstall, record, saveFixes, WRAPPER };
