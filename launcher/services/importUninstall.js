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
  // GOG Galaxy and EA register an uninstaller with Windows.
  return ["gog", "ea"].includes(String(record.store || "").toLowerCase());
}

/**
 * Pick how to uninstall an imported game.
 * Returns { kind: "steam", url } | { kind: "run", file, args } | null.
 */
function planImportUninstall(record, registryRows = [], deps = {}) {
  if (!record) return null;
  const steamId = steamIdFor(record);
  if (steamId) return { kind: "steam", url: `steam://uninstall/${steamId}` };
  const dir = record.dir || (record.exe ? path.win32.dirname(record.exe) : null);
  if (!dir) return null;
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

module.exports = { canUninstallImport, parseUninstallString, planImportUninstall, rootUninstaller, steamIdFor };
