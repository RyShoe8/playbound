/**
 * Which file in an install folder is the game.
 *
 * Windows' uninstall registry tells us where an installer put a game, and for
 * a recipe that names its executable that is the end of it. The gap is the
 * game that names nothing — a newly added catalog row with no knownExePaths —
 * where the folder is known, the .exe is sitting in it, and the launcher still
 * reports the install as not found because it was only ever looking for names
 * it had been given in advance.
 *
 * Two things make guessing safe enough to do:
 *
 * The rejects are absolute. An uninstaller, a bundled redistributable or a
 * crash reporter is never the game, and pointing Play at unins000.exe is worse
 * than finding nothing — it offers to remove the game the player just
 * installed.
 *
 * The accepts are conservative. A file has to look like the game by name, or
 * be the only plausible executable near the top of the folder. Anything else
 * is left for the player to pick by hand, which is a working outcome; a
 * confident wrong answer is not.
 *
 * Run: node services/exeCandidates.test.js
 */

/** Never the game, whatever else is in the folder. */
const NEVER_THE_GAME = [
  /^unins\d*\.exe$/i,
  /^uninstall(er)?\.exe$/i,
  /^uninst\.exe$/i,
  /^setup\.exe$/i,
  /^install(er)?\.exe$/i,
  /^vc_?redist.*\.exe$/i,
  /^dxsetup\.exe$/i,
  /^dotnet.*\.exe$/i,
  /^(ue4prereqsetup|oalinst|directx.*)\.exe$/i,
  /^crash(report|handler|pad).*\.exe$/i,
  /^.*(unins|uninstall).*\.exe$/i,
  /^.*([_\-\.]|^)install(er)?([_\-\.].*)?\.exe$/i,
  /^.*([_\-\.]|^)setup([_\-\.].*)?\.exe$/i,
  /^wininst.*\.exe$/i,
];

const INSTALLER_PATTERNS = [
  /^.*([_\-\.]|^)install(er)?([_\-\.].*)?\.exe$/i,
  /^.*([_\-\.]|^)setup([_\-\.].*)?\.exe$/i,
];

function baseName(file) {
  const parts = String(file || "").split(/[\\/]/);
  return parts[parts.length - 1] || "";
}

function depthOf(file) {
  return String(file || "").split(/[\\/]/).length - 1;
}

function isUninstallerExe(file) {
  const base = baseName(file);
  return NEVER_THE_GAME.some((re) => re.test(base));
}

function isInstallerExe(file) {
  const base = baseName(file);
  if (!/\.exe$/i.test(base)) return false;
  if (/^.*(unins|uninstall).*\.exe$/i.test(base)) return false;
  if (/crash(report|handler|pad)/i.test(base)) return false;
  if (/^(vc_?redist|dxsetup|dotnet|ue4prereqsetup|oalinst|directx|wininst)/i.test(base)) return false;
  return INSTALLER_PATTERNS.some((re) => re.test(base));
}

function norm(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * @param {object} opts
 * @param {string[]} opts.files Paths relative to the install root, any depth.
 * @param {string[]} [opts.wanted] Basenames a recipe already named, tried first.
 * @param {string} [opts.title]
 * @param {string} [opts.slug]
 * @returns {string | null} one of `files`, or null to leave it to the player
 */
function chooseExeFromListing({ files = [], wanted = [], title = "", slug = "" } = {}) {
  const launchables = files.filter((f) => /\.(exe|bat|cmd)$/i.test(f));
  const exes = launchables.filter((f) => /\.exe$/i.test(f));
  const byDepth = (a, b) => depthOf(a) - depthOf(b) || a.length - b.length;

  const want = new Set(wanted.map((w) => baseName(w).toLowerCase()).filter(Boolean));
  if (want.size) {
    const named = launchables
      .filter((f) => !isUninstallerExe(f) && want.has(baseName(f).toLowerCase()))
      .sort(byDepth);
    if (named.length) return named[0];
  }

  const plausible = exes.filter((f) => !isUninstallerExe(f)).sort(byDepth);
  if (plausible.length === 0) return null;

  /*
   * A name that resembles the game. Both directions, because an installer
   * abbreviates as often as it elaborates: "7kaa.exe" for Seven Kingdoms,
   * "OpenRA.Launcher.exe" for OpenRA.
   */
  const wants = [norm(title), norm(slug)].filter((n) => n.length >= 4);
  const resembles = plausible.filter((f) => {
    const n = norm(baseName(f).replace(/\.exe$/i, ""));
    if (n.length < 3) return false;
    return wants.some((w) => w === n || w.startsWith(n) || n.startsWith(w) || w.includes(n) || n.includes(w));
  });
  if (resembles.length) return resembles[0];

  // Nothing looks like the title. One obvious executable near the top of the
  // folder is still a fair guess; a folder full of them is not.
  const shallow = plausible.filter((f) => depthOf(f) <= 1);
  if (shallow.length === 1) return shallow[0];

  return null;
}

/**
 * An exe hint written as a regular expression, read as the names it means.
 *
 * Catalog hints are file names ("SorR.exe", "a.exe|b.exe"), and every reader
 * treats them that way: findExecutable escapes them, and the drive scan drops
 * any hint with a backslash in it as a path. A few rows were saved as patterns
 * instead ("solarus-run\.exe", "^8bit_killer\.exe$"), so the scan had no
 * names to look for and the picker matched nothing. Anchors and escapes are
 * removed here so both spellings mean the same file.
 *
 * Only a part that is an escaped name is changed: a real path such as
 * "bin\Game.exe" has no escaped dot and keeps its separator.
 * @param {unknown} hint
 * @returns {string|undefined}
 */
function normalizeExeHint(hint) {
  if (typeof hint !== "string") return hint == null ? undefined : hint;
  const parts = hint.split("|").map((part) => {
    let p = part.trim();
    const anchored = /^\^|\$$/.test(p);
    const escaped = /\\[.\-_ ()\[\]+]/.test(p);
    if (!anchored && !escaped) return p;
    p = p.replace(/^\^/, "").replace(/\$$/, "");
    if (escaped) p = p.replace(/\\([.\-_ ()\[\]+])/g, "$1");
    return p.trim();
  }).filter(Boolean);
  return parts.length ? parts.join("|") : undefined;
}

module.exports = { chooseExeFromListing, isUninstallerExe, isInstallerExe, normalizeExeHint, NEVER_THE_GAME };
