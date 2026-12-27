"use strict";

/**
 * One-click uninstall for games PlayBound found but did not install.
 *
 * PlayBound does not own these files, so it never deletes them itself. It
 * hands the job to whoever installed the game: Steam's own uninstall prompt,
 * or the uninstaller the game shipped with (GOG, EA and most offline
 * installers leave one in the game folder or register one with Windows).
 * Once the files are gone the library entry is removed.
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT_UNINSTALLER = /^(?:unins\d{3}|uninstall|uninst|uninstaller|uninstall_game)\.exe$/i;

function normalizeDir(dir) {
  return String(dir || "")
    .replace(/^"|"$/g, "")
    .trim()
    .replace(/[\\/]+$/, "")
    .replace(/\//g, "\\")
    .toLowerCase();
}

function inside(root, file) {
  const relative = path.win32.relative(String(root || ""), String(file || ""));
  return Boolean(relative) && !relative.startsWith("..") && !path.win32.isAbsolute(relative);
}

function steamIdFor(record) {
  const id = record?.store === "steam" ? record.storeId : record?.steamImportId || record?.steamId;
  if (/^\d+$/.test(String(id || ""))) return String(id);
  const fromSlug = /^custom-steam-(\d+)$/.exec(String(record?.slug || ""))?.[1];
  return fromSlug || null;
}

/** The uninstaller a game keeps next to its own files, if any. */
function rootUninstaller(dir, { readdir = (d) => fs.readdirSync(d) } = {}) {
  if (!dir) return null;
  let names;
  try { names = readdir(dir); } catch { return null; }
  const matches = names.filter((name) => ROOT_UNINSTALLER.test(name)).sort();
  return matches.length ? path.win32.join(dir, matches[matches.length - 1]) : null;
}

/**
 * Split a registry UninstallString into a file and its arguments.
 * Only two shapes are accepted: MsiExec with a product code, and an .exe
 * that lives inside the game's own folder. Anything else is ignored rather
 * than run, because the string comes from the registry, not from us.
 */
function parseUninstallString(raw, gameDir) {
  const text = String(raw || "").trim();
  if (!text) return null;
  const msi = /^"?(?:[a-z]:\\windows\\system32\\)?msiexec(?:\.exe)?"?\s+\/[ixu]\s*(\{[0-9a-f-]{36}\})/i.exec(text);
  if (msi) return { file: "msiexec.exe", args: ["/x", msi[1]] };
  const quoted = /^"([^"]+\.exe)"\s*(.*)$/i.exec(text);
  const bare = quoted ? null : /^(.+?\.exe)(?:\s+(.*))?$/i.exec(text);
  const file = quoted?.[1] || bare?.[1];
  if (!file || !path.win32.isAbsolute(file) || !inside(gameDir, file)) return null;
  const rest = String(quoted?.[2] ?? bare?.[2] ?? "").trim();
  const args = rest.match(/"[^"]*"|\S+/g)?.map((arg) => arg.replace(/^"|"$/g, "")) || [];
  return { file, args };
}

/** Whether the library can offer an Uninstall button without asking Windows. */
function canUninstallImport(record, deps = {}) {
  if (!record || (!record.custom && !String(record.slug || "").startsWith("custom-"))) return false;
  if (steamIdFor(record)) return true;
  if (rootUninstaller(record.dir, deps)) return true;
  return Boolean(record.dir || record.exe);
}

/**
 * Pick how to uninstall an imported game.
 * Returns { kind: "steam", url } | { kind: "run", file, args } | null.
 */
function planImportUninstall(record, registryRows = [], deps = {}) {
  if (!record) return null;
  if (record.slug === "genshin-impact" && !/^(GenshinImpact|YuanShen)\.exe$/i.test(path.win32.basename(record.exe || ""))) return null;
  const steamId = steamIdFor(record);
  if (steamId) return { kind: "steam", url: `steam://uninstall/${steamId}` };
  const dir = record.dir || (record.exe ? path.win32.dirname(record.exe) : null);
  if (!dir) return null;
  if (!/^[a-z]:[\\/].+/i.test(dir) || !normalizeDir(dir).slice(2)) return null;
  if (record.exe && !inside(dir, record.exe)) return null;
  const own = rootUninstaller(dir, deps);
  if (own) return { kind: "run", file: own, args: [] };
  const wanted = normalizeDir(dir);
  for (const row of Array.isArray(registryRows) ? registryRows : []) {
    if (normalizeDir(row?.InstallLocation) !== wanted) continue;
    const parsed = parseUninstallString(row.UninstallString, dir);
    if (parsed) return { kind: "run", ...parsed };
  }
  return null;
}

// A launcher.exe is not evidence that Genshin is installed. HoYoPlay is
// shared with other games and must never be removed as a game uninstaller.
const ambiguousName = value => /^(?:launcher|game|start|play|client|run|main|launch|gameclient|solarus-run|dosbox|retroarch|javaw?)\.exe$/i.test(path.win32.basename(value || ""));
function validGameTarget(slug, exe) {
  if (slug && !slug.startsWith("custom-") && slug !== "city-of-heroes-homecoming" &&
      /[\\/]Homecoming[\\/]bin[\\/]win(?:32|64)[\\/]launcher\.exe$/i.test(exe)) return false;
  if (slug !== "genshin-impact" || !exe) return true;
  return /^(GenshinImpact|YuanShen|HoYoPlay)\.exe$/i.test(path.win32.basename(exe)) ||
    /[\\/](?:HoYoPlay|Genshin Impact)[\\/]launcher\.exe$/i.test(exe);
}

function externalRemoval(state, slug, key) {
  const game = state[slug];
  const target = key ? game?.editions?.[key] : game;
  if (!target) throw new Error("This install is no longer in your library.");
  const paths = obj => [obj?.exe, obj?.dir].filter(Boolean).map(normalizeDir);
  const selected = paths(target);
  if (!selected.length) throw new Error("Locate the game first.");
  const shared = obj => paths(obj).some(p => selected.includes(p));
  if (!validGameTarget(slug, target.exe) || Object.entries(state).some(([other, item]) =>
      other !== slug && item && [item, ...Object.values(item.editions || {})].some(shared))) {
    throw new Error("This installation appears to belong to another game. Use Locate to select the correct game before uninstalling.");
  }
  if (key && Object.entries(game.editions).some(([other, item]) => other !== key && shared(item)))
    throw new Error("Other editions use this installation. Remove the edition from your library separately.");
  return { ...target, slug, custom: game.custom, title: game.title,
    store: target.store || game.store || game.provider, storeId: target.storeId || (!target.store ? game.storeId : undefined),
    steamImportId: game.steamImportId, flatpakId:game.flatpakId };
}

function storeHandoff(record) {
  const store = String(record.store || "").toLowerCase();
  if (store === "epic" || store === "epic games") return {kind:"library", name:"Epic Games Launcher", url:"com.epicgames.launcher://store/library"};
  if (store === "steam") return {kind:"library", name:"Steam", url:"steam://open/games"};
  return { kind:"settings", name:"Windows Installed apps", url:"ms-settings:appsfeatures" };
}

function unixPlan(record, platform) {
  if (!record?.custom) return null;
  const id = steamIdFor(record);
  if (id) return {kind:"steam", url:"steam://uninstall/"+id};
  const app = record.flatpakId;
  if (platform !== "linux" || !app || !/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+){2,}$/.test(app) ||
      record.slug !== "custom-flatpak-" + app.toLowerCase().replaceAll(".", "_") ||
      path.posix.basename(record.exe || "") !== app+".desktop") return null;
  const root = path.posix.dirname(record.exe);
  if (!root.endsWith("/flatpak/exports/share/applications")) return null;
  return {kind:"flatpak",args:["uninstall",root.startsWith("/var/lib/")?"--system":"--user","--noninteractive","--assumeyes","--app",app]};
}

function repairDetections(state) {
  for (const [slug, game] of Object.entries(state)) {
    if (game?.version !== "detected" || game.custom || typeof game.exe !== "string" || !game.exe || validGameTarget(slug, game.exe)) continue;
    if (game.editions && (Object.keys(game.editions).length !== 1 || game.editions.official?.exe !== game.exe)) continue;
    delete state[slug];
  }
  return state;
}

module.exports = { ambiguousName, repairDetections, unixPlan, validGameTarget, externalRemoval, storeHandoff, canUninstallImport, parseUninstallString, planImportUninstall, rootUninstaller, steamIdFor };
