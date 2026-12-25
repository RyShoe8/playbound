"use strict";

/**
 * Put a mod package on top of a copied base game.
 *
 * Old mods come as an archive, as an archive holding a setup program, or as a
 * bare setup program. Archives and Clickteam installers are unpacked without
 * running anything. An NSIS installer can only be run, so that needs a recipe
 * of kind "locate-then-nsis" with the installer's checksum pinned in the
 * catalog. Which path applies is read from the file, never from its name.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { isClickteamInstaller, extractClickteamInstaller } = require("./clickteamInstaller");

const NSIS_MARKER = Buffer.from("efbeadde4e756c6c736f6674496e7374", "hex");
const NSIS_SCAN_BYTES = 4 * 1024 * 1024;
const MD5 = /^[a-f0-9]{32}$/i;

/** The recipe's own overlay first, then `extraOverlays` in catalog order. */
function overlaySteps(entry) {
  const main = {
    url: entry.overlayUrl || entry.url || null,
    fileName: entry.overlayFileName || entry.fileName || null,
    dest: entry.overlayDest || "",
    checksumMd5: entry.checksumMd5 || null,
    installerName: entry.archiveInstallerName || null,
  };
  const extras = (Array.isArray(entry.extraOverlays) ? entry.extraOverlays : []).map((step) => ({
    url: step.url,
    fileName: step.fileName || null,
    dest: step.dest || "",
    checksumMd5: step.checksumMd5 || null,
    installerName: step.installerName || null,
  }));
  for (const step of extras) {
    if (!/^https:\/\//i.test(String(step.url || ""))) throw new Error("An edition download has no secure address.");
  }
  for (const step of [main, ...extras]) {
    for (const name of [step.fileName, step.installerName]) {
      if (name && (/[\\/:\x00-\x1f]/.test(name) || name === "." || name === "..")) {
        throw new Error(`Unsafe edition file name: ${name}`);
      }
    }
  }
  return [main, ...extras];
}

async function isNsisInstaller(file) {
  const handle = await fsp.open(file, "r");
  try {
    const { size } = await handle.stat();
    const head = Buffer.alloc(Math.min(size, NSIS_SCAN_BYTES));
    await handle.read(head, 0, head.length, 0);
    return head.toString("latin1", 0, 2) === "MZ" && head.includes(NSIS_MARKER);
  } finally {
    await handle.close();
  }
}

/** /D must come last and unquoted, even when the path has spaces, so Node must not add quotes. */
function runNsisInstaller(file, destDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, ["/S", `/D=${destDir}`], {
      windowsHide: true, windowsVerbatimArguments: true, stdio: "ignore",
    });
    child.once("error", reject);
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`The mod installer stopped with code ${code}.`)));
  });
}

function findInstaller(dir, name) {
  const wanted = name.toLowerCase();
  for (const item of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (item.isFile() && item.name.toLowerCase() === wanted) return path.join(item.parentPath || item.path, item.name);
  }
  return null;
}

/**
 * Apply one downloaded package to `destDir`.
 *
 * `installerName` names a setup program inside the archive; everything else in
 * that archive (a readme, usually) is left out. `runInstaller` is set only
 * when the recipe is allowed to run a program and the file matched its pin.
 */
async function applyOverlayPackage({ file, destDir, installerName, runInstaller, extractArchive, sevenZip, onPercent }) {
  await fsp.mkdir(destDir, { recursive: true });
  if (installerName) {
    const scratch = `${file}-unpacked`;
    await fsp.rm(scratch, { recursive: true, force: true });
    try {
      await extractArchive(file, scratch);
      const inner = findInstaller(scratch, installerName);
      if (!inner) throw new Error(`The download does not contain ${installerName}.`);
      await applySetupProgram({ file: inner, destDir, runInstaller, sevenZip, onPercent });
    } finally {
      await fsp.rm(scratch, { recursive: true, force: true }).catch(() => {});
    }
    return;
  }
  if (/\.exe$/i.test(file) && ((await isClickteamInstaller(file)) || (await isNsisInstaller(file)))) {
    await applySetupProgram({ file, destDir, runInstaller, sevenZip, onPercent });
    return;
  }
  await extractArchive(file, destDir);
}

async function applySetupProgram({ file, destDir, runInstaller, sevenZip, onPercent }) {
  if (await isClickteamInstaller(file)) {
    await extractClickteamInstaller(file, destDir, { sevenZip, onPercent });
  } else if (await isNsisInstaller(file)) {
    if (!runInstaller) throw new Error("This mod's setup program is not approved to run. Report this edition so we can fix it.");
    await runInstaller(file, destDir);
  } else {
    throw new Error("PlayBound does not recognise this mod's setup program.");
  }
}

/** The NSIS runner for this step, or null when the recipe may not run programs. */
function installerRunner(entry, step, platform = process.platform) {
  const pinned = MD5.test(String(step.checksumMd5 || ""));
  return entry.kind === "locate-then-nsis" && pinned && platform === "win32" ? runNsisInstaller : null;
}

/**
 * The folder that holds every directory in `rootDirs`: `dir` itself, up to
 * three levels above it, or one level below. A game whose program sits in
 * Bin32\ is otherwise mistaken for that one folder.
 */
function findBaseRoot(dir, rootDirs) {
  if (!Array.isArray(rootDirs) || !rootDirs.length) return dir;
  const complete = (candidate) => rootDirs.every((name) => {
    try {
      return fs.statSync(path.join(candidate, name)).isDirectory();
    } catch {
      return false;
    }
  });
  let current = path.resolve(dir);
  for (let up = 0; up <= 3; up += 1) {
    if (complete(current)) return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  try {
    const below = fs.readdirSync(dir, { withFileTypes: true }).filter((item) => item.isDirectory());
    return below.map((item) => path.join(dir, item.name)).find(complete) || null;
  } catch {
    return null;
  }
}

/** Fail the install when the mod did not land where the recipe says it does. */
function assertExpectedPaths(gameDir, expectedPaths) {
  for (const relative of Array.isArray(expectedPaths) ? expectedPaths : []) {
    const full = path.resolve(gameDir, relative);
    if (path.relative(gameDir, full).startsWith("..") || !fs.existsSync(full)) {
      throw new Error(`The mod did not install completely: ${relative} is missing. Try again.`);
    }
  }
}

module.exports = {
  overlaySteps, applyOverlayPackage, installerRunner, isNsisInstaller, findBaseRoot, assertExpectedPaths,
};
