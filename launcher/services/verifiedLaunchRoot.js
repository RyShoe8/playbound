"use strict";

// Generic, opt-in package-root verification. Catalog data supplies file identity
// and the payload child; no game slug or filesystem fallback is selected here.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { isXr3daClient, xrEngineWorkingDirectory, xrEngineDefaultArgs } = require("./xrEngineLaunch");

const CONTRACT = "xr-engine-default";
const CAPABILITY = "verified-launch-root";
const MAX_CONFIG_BYTES = 64 * 1024;

function relativeParts(value) {
  if (typeof value !== "string" || !value || value.length > 250 || /[:*?\[\]{}\0]/.test(value)) return null;
  const parts = value.split(/[\\/]/);
  return parts.some(p => !p || p === "." || p === ".." || /[. ]$/.test(p)) ? null : parts;
}

function absoluteLocal(value) {
  if (typeof value !== "string" || !path.isAbsolute(value) || /^[\\/]{2}/.test(value) || value.includes("\0")) return null;
  const root = path.parse(value).root;
  const parts = value.slice(root.length).split(/[\\/]/);
  if (!parts.length || parts.some(p => !p || p === "." || p === ".." || /[:*?\[\]{}\0]/.test(p) || /[. ]$/.test(p))) return null;
  return path.resolve(value);
}

function samePath(a, b) {
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/** Called with the authoritative launch inputs, for both launch and manual IPC.
 * args must be explicit (including []); absence is unknown, not default args.
 * Do not call with invented [] if player/catalog/edition arguments are unresolved.
 * This mirrors GameLauncher's XR defaults and cwd selection, not its other routes.
 */
function createVerifiedLaunchContext({ executable, gameSlug, args, cwd, platform = process.platform } = {}) {
  const exe = absoluteLocal(executable);
  if (platform !== "win32" || !exe || !isXr3daClient(exe) || typeof gameSlug !== "string" || !gameSlug
      || !Array.isArray(args) || args.some(a => typeof a !== "string")
      || (cwd !== undefined && cwd !== null && (typeof cwd !== "string" || !cwd))) return null;
  const standardCwd = xrEngineWorkingDirectory(exe, gameSlug);
  const effectiveCwd = cwd || standardCwd;
  if (!absoluteLocal(effectiveCwd) || !samePath(path.resolve(effectiveCwd), standardCwd)) return null;
  const defaults = xrEngineDefaultArgs(exe, gameSlug);
  // Fail closed for every custom argument, including -fsltx and -overlaypath.
  if (args.some(a => !defaults.includes(a)) || new Set(args).size !== args.length) return null;
  const effectiveArgs = [...args];
  for (const arg of defaults) if (!effectiveArgs.includes(arg)) effectiveArgs.push(arg);
  return Object.freeze({ contract: CONTRACT, executable: exe, gameSlug,
    cwd: standardCwd, args: Object.freeze(effectiveArgs), platform });
}

function validRule(rule) {
  return rule && typeof rule === "object" && !Array.isArray(rule)
    && Object.keys(rule).every(k => ["marker", "config", "sha256", "child", "maxParents", "launchContract"].includes(k))
    && relativeParts(rule.marker) && relativeParts(rule.config) && relativeParts(rule.child)
    && typeof rule.sha256 === "string" && /^[a-f0-9]{64}$/.test(rule.sha256)
    && Number.isInteger(rule.maxParents) && rule.maxParents >= 0 && rule.maxParents <= 4
    && rule.launchContract === CONTRACT;
}

// lstat every ancestor and child component, never follow a junction to get to
// the marker/config/save folder. Missing payload children are permitted.
function safeChain(filename, type, allowMissing = false) {
  const full = absoluteLocal(filename);
  if (!full) return false;
  let cursor = path.parse(full).root;
  const parts = full.slice(cursor.length).split(path.sep);
  for (let i = 0; i < parts.length; i++) {
    cursor = path.join(cursor, parts[i]);
    let st;
    try { st = fs.lstatSync(cursor); }
    catch (error) { if (allowMissing && error.code === "ENOENT") return true; return false; }
    if (st.isSymbolicLink()) return false;
    if (i < parts.length - 1 || type === "directory") { if (!st.isDirectory()) return false; }
    else if (!st.isFile()) return false;
  }
  return true;
}

function exactConfig(filename, digest) {
  if (!safeChain(filename, "file")) return false;
  let fd;
  try {
    const before = fs.lstatSync(filename);
    if (before.size > MAX_CONFIG_BYTES) return false;
    fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.size !== before.size || opened.ino !== before.ino || opened.dev !== before.dev) return false;
    const bytes = Buffer.alloc(MAX_CONFIG_BYTES + 1);
    let used = 0;
    while (used < bytes.length) {
      const count = fs.readSync(fd, bytes, used, bytes.length - used, null);
      if (!count) break;
      used += count;
    }
    if (used > MAX_CONFIG_BYTES || used !== opened.size || !safeChain(filename, "file")) return false;
    const after = fs.lstatSync(filename);
    if (after.ino !== opened.ino || after.dev !== opened.dev || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs) return false;
    return crypto.createHash("sha256").update(bytes.subarray(0, used)).digest("hex") === digest;
  } catch { return false; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}

function resolveVerifiedLaunchRoot(rule, ctx = {}) {
  if (!validRule(rule) || (ctx.platform || process.platform) !== "win32") return null;
  const binding = ctx.verifiedLaunch;
  if (!binding || binding.contract !== CONTRACT || binding.platform !== "win32" || !absoluteLocal(binding.cwd)) return null;
  const exe = absoluteLocal(ctx.executable);
  if (!exe || !samePath(exe, binding.executable || "")) return null;
  const checked = createVerifiedLaunchContext(binding);
  if (!checked || checked.args.length !== binding.args.length || checked.args.some((a, i) => a !== binding.args[i])) return null;
  const root = checked.cwd;
  const marker = path.join(root, ...relativeParts(rule.marker));
  // The marker is the launched binary, not merely a similarly named sibling.
  if (!samePath(marker, exe)) return null;
  let ancestor = path.dirname(exe), depth = 0;
  while (!samePath(ancestor, root) && depth < rule.maxParents) {
    ancestor = path.dirname(ancestor); depth++;
  }
  if (!samePath(ancestor, root) || !safeChain(marker, "file")) return null;
  if (!exactConfig(path.join(root, ...relativeParts(rule.config)), rule.sha256)) return null;
  const directory = path.join(root, ...relativeParts(rule.child));
  return safeChain(directory, "directory", true) ? directory : null;
}

/** Pass as SaveData/CloudSaves assertCurrent. It re-reads the authoritative
 * context as well as marker/config bytes before mutation and after staging.
 */
function bindVerifiedLaunchRoot(rule, contextFor) {
  const directory = resolveVerifiedLaunchRoot(rule, contextFor());
  if (!directory) return null;
  return { directory, assertCurrent() {
    if (resolveVerifiedLaunchRoot(rule, contextFor()) !== directory) {
      throw Object.assign(new Error("Verified save launch root changed or is no longer supported"), { code: "SAVE_ROOT_CHANGED" });
    }
  } };
}

module.exports = { CAPABILITY, createVerifiedLaunchContext, resolveVerifiedLaunchRoot, bindVerifiedLaunchRoot, validRule };
