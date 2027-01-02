"use strict";

/**
 * Per-game fixes that come from the catalog, not from launcher code.
 *
 * A game's catalog entry (launcherInstall.fixes, or an edition's
 * installConfig.playbound_installer.fixes) describes what the launcher should
 * do for it: which binary to prefer, which arguments and environment to add,
 * which config file to seed or patch, where its mods go. This module reads
 * that description and does it, using a fixed set of actions. Nothing here
 * names a game: adding or changing a fix is a catalog edit, not a launcher
 * release.
 *
 * Shape (every key optional):
 *
 *   exeHint          "A.exe|B.exe" or { win32, darwin, linux }
 *   extraExePaths    ["%ProgramFiles(x86)%\\7kaa\\7kaa.exe", "{steamLibrary}\\steamapps\\…"]
 *                    or { win32: [...], darwin: [...], linux: [...] }
 *   storeFolderNames ["fearplatinumcollection"]  extra folder names to look for in store roots
 *   preferExe        [{ names: ["daemon.exe", …], platforms?, editions?, excludeEditions?,
 *                       whenLaunchMatches? }]
 *   args             [{ add: [...], position?: "start", unlessPresent?, removeMatching?, platforms?, editions? }]
 *   env              [{ name: "__COMPAT_LAYER", value: "HighDpiAware", platforms? }]
 *   window           { maximize?: { titles: [...] }, resize?: { processName, width, height } }
 *   configs          [{ writer, path?, params?, platforms?, editions? }]  see writers.js
 *   modsDir          "%APPDATA%/OpenTTD" | [first existing, else first] | { paths, fallback },
 *                    optionally per platform { win32, darwin, linux, default }
 *   uninstallSettleMs 4000
 *   startScript      "launch_coop.vbs"  start the game through its own script (Windows)
 *   installWaitMinutes 180              how long to wait for a publisher's setup to deliver the game
 *
 * Platform filters use Node's names: win32, darwin, linux. Edition filters
 * use edition slugs. Catalog keys must match /^[A-Za-z][A-Za-z0-9_]*$/, which
 * is why env is a list of { name, value } rather than a map.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");

const PLATFORMS = new Set(["win32", "darwin", "linux"]);

function isRecord(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Game-level fixes, with the edition's own fixes layered over them key by key. */
function mergeFixes(gameFixes, editionFixes) {
  const a = isRecord(gameFixes) ? gameFixes : null;
  const b = isRecord(editionFixes) ? editionFixes : null;
  if (!a && !b) return null;
  return { ...(a || {}), ...(b || {}) };
}

function hasFixes(fixes) {
  return isRecord(fixes) && Object.keys(fixes).length > 0;
}

/** A value that may be given once or per platform. */
function forPlatform(value, platform = process.platform) {
  if (value == null) return undefined;
  if (isRecord(value) && Object.keys(value).some((k) => PLATFORMS.has(k) || k === "default")) {
    return value[platform] ?? value.default;
  }
  return value;
}

function asList(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

/** Whether a rule's platform and edition filters let it run here. */
function applies(rule, { platform = process.platform, editionSlug = null } = {}) {
  if (!isRecord(rule)) return false;
  if (Array.isArray(rule.platforms) && rule.platforms.length && !rule.platforms.includes(platform)) return false;
  const ed = editionSlug ? String(editionSlug) : null;
  if (Array.isArray(rule.editions) && rule.editions.length && !(ed && rule.editions.includes(ed))) return false;
  if (Array.isArray(rule.excludeEditions) && ed && rule.excludeEditions.includes(ed)) return false;
  return true;
}

/**
 * Folder roots the tokens stand for. Matches what the launcher already used
 * for mod folders, so a migrated path resolves to the same directory.
 */
function defaultRoots(platform = process.platform) {
  const home = os.homedir();
  const appData =
    process.env.APPDATA ||
    (platform === "darwin" ? path.join(home, "Library", "Application Support") : path.join(home, ".config"));
  const localAppData =
    process.env.LOCALAPPDATA ||
    (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, "AppData", "Local") : path.join(home, "AppData", "Local"));
  const documents =
    platform === "darwin" ? path.join(home, "Documents") : path.join(process.env.USERPROFILE || home, "Documents");
  return {
    APPDATA: appData,
    LOCALAPPDATA: localAppData,
    DOCUMENTS: documents,
    USERPROFILE: process.env.USERPROFILE || home,
    HOME: home,
    ProgramFiles: process.env.ProgramFiles || null,
    "ProgramFiles(x86)": process.env["ProgramFiles(x86)"] || null,
  };
}

/**
 * Expand %TOKEN% and {placeholder} in a catalog path. Returns every
 * expansion (a {steamLibrary} path yields one per library), or [] when a
 * token has no value on this machine — a path that cannot exist is dropped
 * rather than guessed.
 */
function expandPath(raw, ctx = {}) {
  const roots = ctx.roots || defaultRoots(ctx.platform);
  let out = [String(raw || "")];
  if (!out[0]) return [];
  const sub = (s, re, fn) => s.replace(re, (m, name) => {
    const v = fn(name);
    return v == null ? `\u0000` : v;
  });
  out = out.map((s) => sub(s, /%([A-Za-z()0-9_ ]+)%/g, (name) => (name in roots ? roots[name] : process.env[name] ?? null)));
  const single = { exeDir: ctx.exeDir, installDir: ctx.installDir };
  out = out.map((s) => sub(s, /\{(exeDir|installDir)\}/g, (name) => single[name] ?? null));
  if (out.some((s) => s.includes("{steamLibrary}"))) {
    const libs = typeof ctx.steamLibraryRoots === "function" ? ctx.steamLibraryRoots() || [] : [];
    out = out.flatMap((s) => (s.includes("{steamLibrary}") ? libs.map((lib) => s.split("{steamLibrary}").join(lib)) : [s]));
  }
  return out.filter((s) => !s.includes("\u0000")).map((s) => path.normalize(s.replace(/[\\/]+/g, path.sep)));
}

/** First candidate that exists, else the first one that expanded. */
function firstExistingPath(candidates, ctx = {}, exists = fs.existsSync) {
  const expanded = asList(candidates).flatMap((c) => expandPath(c, ctx));
  return expanded.find((p) => exists(p)) || expanded[0] || null;
}

function exeHint(fixes, platform = process.platform) {
  const v = forPlatform(fixes?.exeHint, platform);
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function extraExePaths(fixes, ctx = {}) {
  const list = asList(forPlatform(fixes?.extraExePaths, ctx.platform || process.platform));
  return list.flatMap((p) => (p && typeof p === "object" ? (applies(p, ctx) ? expandPath(p.path, ctx) : []) : expandPath(p, ctx)));
}

function storeFolderNames(fixes) {
  return asList(fixes?.storeFolderNames).map(String).filter(Boolean);
}

/**
 * Pick the preferred binary in the install folder, like the engine binary
 * beside a starter that drops join arguments. Returns the launch state,
 * changed only when a preferred binary exists and differs from the current one.
 */
function resolvePreferredExe(fixes, state, h) {
  let next = state;
  for (const rule of asList(fixes?.preferExe)) {
    if (!applies(rule, { platform: h.platform, editionSlug: next.edSlug })) continue;
    const info = next.info || {};
    if (!info.dir || !Array.isArray(rule.names) || !rule.names.length) continue;
    if (rule.whenLaunchMatches && !new RegExp(rule.whenLaunchMatches, "i").test(path.basename(next.launchPath || ""))) continue;
    const found = rule.names.map((n) => h.findNamedPortableExe(info.dir, n));
    if (rule.pattern) found.push(h.findExecutable(info.dir, rule.pattern));
    const chosen = typeof h.firstRunnableOnPlatform === "function" ? h.firstRunnableOnPlatform(found) : found.find(Boolean);
    if (!chosen) continue;
    let launchPath = next.launchPath;
    if (launchPath !== chosen) {
      h.persistEditionExe(next.slug, next.edSlug, launchPath, chosen);
      launchPath = chosen;
    }
    if (rule.ensureExecutable && typeof h.ensureUnixExecutable === "function") launchPath = h.ensureUnixExecutable(launchPath);
    next = { ...next, launchPath, info: { ...info, exe: launchPath } };
    break;
  }
  return next;
}

/**
 * Arguments the catalog adds. Returns a new array.
 * rule: { add: [...], position?: "start" | "end", unlessPresent?, removeMatching? (regex source) }
 */
function applyArgs(fixes, args, ctx = {}) {
  let out = [...(args || [])];
  for (const rule of asList(fixes?.args)) {
    if (!applies(rule, ctx)) continue;
    if (rule.removeMatching) {
      const re = new RegExp(rule.removeMatching);
      out = out.filter((a) => !re.test(String(a)));
    }
    if (!Array.isArray(rule.add) || !rule.add.length) continue;
    if (rule.unlessPresent && out.includes(rule.unlessPresent)) continue;
    const add = rule.add.map(String);
    if (rule.position === "start") out = [...add, ...out];
    else out = [...out, ...add];
  }
  return out;
}

/** Environment variables the catalog adds, or null. */
function envFor(fixes, ctx = {}) {
  const out = {};
  for (const item of asList(fixes?.env)) {
    if (!applies(item, ctx) || !item.name) continue;
    out[String(item.name)] = String(item.value ?? "");
  }
  return Object.keys(out).length ? out : null;
}

function windowFixes(fixes) {
  const w = isRecord(fixes?.window) ? fixes.window : null;
  if (!w) return null;
  const maximize = isRecord(w.maximize) ? { titles: asList(w.maximize.titles).map(String) } : null;
  const r = isRecord(w.resize) ? w.resize : null;
  const resize =
    r && r.processName
      ? { processName: String(r.processName), width: Number(r.width) || 1280, height: Number(r.height) || 720 }
      : null;
  return maximize || resize ? { maximize, resize } : null;
}

/**
 * The folder a game's mods go in, or null when the catalog names none.
 * modsDir: a path, a list (first that exists, else the first), or
 * { paths: [...], fallback } (first that exists, else the fallback);
 * any of these may be given per platform.
 */
function modsDir(fixes, ctx = {}, exists = fs.existsSync) {
  const v = forPlatform(fixes?.modsDir, ctx.platform || process.platform);
  if (v == null) return null;
  if (isRecord(v) && Array.isArray(v.paths)) {
    const found = v.paths.flatMap((c) => expandPath(c, ctx)).find((p) => exists(p));
    if (found) return found;
    return v.fallback ? expandPath(v.fallback, ctx)[0] || null : firstExistingPath(v.paths, ctx, () => false);
  }
  return firstExistingPath(v, ctx, exists);
}

function uninstallSettleMs(fixes, fallback = 1500) {
  const n = Number(fixes?.uninstallSettleMs);
  return Number.isFinite(n) && n > 0 && n <= 30_000 ? n : fallback;
}

/**
 * The publisher's own start script, for a mod that only works when its script
 * starts it (it updates the files and passes the game's folders). Windows
 * Script Host only, and only a plain file name: the script has to sit beside
 * the installed program.
 */
function startScript(fixes, platform = process.platform) {
  const name = fixes?.startScript;
  return platform === "win32" && typeof name === "string" && /^[\w-][\w .-]{0,79}\.vbs$/i.test(name) ? name : null;
}

/** The script beside this program, or null when it is not there. */
function startScriptBeside(fixes, exe, platform = process.platform) {
  const name = startScript(fixes, platform);
  if (!name || !exe) return null;
  const file = path.join(path.dirname(exe), name);
  try {
    return fs.lstatSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** False only when the catalog names a start script and this copy lacks it (another edition's program). */
function hasRequiredStartScript(fixes, exe, platform = process.platform) {
  return !startScript(fixes, platform) || startScriptBeside(fixes, exe, platform) !== null;
}

function installWaitMs(fixes, fallback) {
  const n = Number(fixes?.installWaitMinutes);
  return Number.isInteger(n) && n > 0 && n <= 240 ? n * 60_000 : fallback;
}

/** Run each config writer the catalog names. Errors are logged; the launch goes on. */
async function runConfigs(fixes, ctx) {
  const writers = require("./writers");
  let ok = true;
  for (const rule of asList(fixes?.configs)) {
    if (!applies(rule, { platform: ctx.platform, editionSlug: ctx.editionSlug })) continue;
    const writer = writers.get(rule.writer);
    if (!writer) {
      ok = false;
      console.warn(`[catalog-fix] ${ctx.slug}: unknown writer ${rule.writer}`);
      continue;
    }
    try {
      await writer(rule, ctx);
    } catch (err) {
      ok = false;
      console.warn(`[catalog-fix] ${ctx.slug} ${rule.writer} skipped:`, err?.message || err);
    }
  }
  return { ok };
}

/** Take back what a rule marked `whilePlaying` added, once the game has closed. */
async function undoAfterPlay(fixes, ctx) {
  const configs = asList(fixes?.configs)
    .filter((rule) => rule?.writer === "text-line" && rule.params?.whilePlaying && !rule.params.remove)
    .map((rule) => ({ ...rule, params: { ...rule.params, remove: true } }));
  return configs.length ? runConfigs({ configs }, ctx) : { ok: true };
}

module.exports = {
  applies,
  applyArgs,
  envFor,
  exeHint,
  expandPath,
  extraExePaths,
  firstExistingPath,
  forPlatform,
  hasFixes,
  hasRequiredStartScript,
  installWaitMs,
  mergeFixes,
  modsDir,
  resolvePreferredExe,
  runConfigs,
  undoAfterPlay,
  startScript,
  startScriptBeside,
  storeFolderNames,
  uninstallSettleMs,
  windowFixes,
  defaultRoots,
};
