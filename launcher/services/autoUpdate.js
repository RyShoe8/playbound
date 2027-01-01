"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

/**
 * Keeping installed editions and mods current without losing what is in them.
 *
 * An update replaces the whole install folder, and older portable games keep
 * saves and settings right beside the executable. So anything the player's copy
 * did not ship with, and any shipped data file edited since, is carried across.
 * Program code always comes from the new build.
 */

const CODE_FILE = /\.(exe|dll|so|dylib|jar|bin|pak|pk3|pk4|vpk)$/i;
/** Extraction finishes shortly before the install is recorded; allow for slow disks. */
const INSTALL_GRACE_MS = 2 * 60 * 1000;

function normalizedVersion(value) {
  return String(value || "").trim().replace(/^v/i, "");
}

/** A label like "Latest release" names no version, so it cannot be compared. */
function isComparableVersion(value) {
  return /\d/.test(normalizedVersion(value));
}

/**
 * -1, 0 or 1 comparing two version labels by their numbers ("v0.2.12" > "0.2.0"),
 * or null when they are not both plain dotted versions ("release-20250330"
 * versus "1.5" cannot be ordered, and must not be guessed at).
 */
function compareVersions(a, b) {
  const parse = (v) => {
    const m = normalizedVersion(v).match(/^(\d+(?:\.\d+)*)(?:[-+].*)?$/);
    return m ? m[1].split(".").map(Number) : null;
  };
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function shouldUpdateEdition({ fromVersion, toVersion, triedVersion }) {
  const from = normalizedVersion(fromVersion);
  const to = normalizedVersion(toVersion);
  if (!isComparableVersion(from) || !isComparableVersion(to) || from === to) return false;
  /*
   * Never "update" backwards. A stale catalog label (HyperDisc Arena said 0.2.0
   * while v0.2.12 was installed) made every launch reinstall: a GitHub recipe
   * fetches the latest release regardless, so the install never matched the
   * label and the loop never ended.
   */
  if (compareVersions(to, from) === -1) return false;
  // One attempt per release: a failing update must not re-download every launch.
  return normalizedVersion(triedVersion) !== to;
}

/**
 * What to do with an installed mod, given the latest version from the catalog.
 *
 * A GitHub mod records the same tag the catalog reports. Other downloads do not
 * record anything comparable, so the first check only remembers the catalog's
 * value, and an update follows when that value next changes.
 */
function modUpdateAction({ record, downloadKind, latestVersion }) {
  const latest = normalizedVersion(latestVersion);
  if (!latest || downloadKind === "external" || record?.installerManagedExternally) return "none";
  const seen = normalizedVersion(record?.latestSeen);
  if (!seen && downloadKind !== "github-zip") return "remember";
  const current = seen || normalizedVersion(record?.version);
  if (current === latest || normalizedVersion(record?.autoUpdateTriedTo) === latest) return "none";
  if (compareVersions(latest, current) === -1) return "none";
  return "update";
}

function listFiles(root, dir = root, out = []) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.isSymbolicLink()) continue;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) listFiles(root, full, out);
    else out.push(path.relative(root, full));
  }
  return out;
}

const MANIFEST_FILE = ".playbound-manifest.json";
/** Copies can round a modified time, so stamps match within this margin. */
const STAMP_MARGIN_MS = 2000;

function stampsFor(root, files = listFiles(root)) {
  const stamps = {};
  for (const rel of files) {
    if (rel === MANIFEST_FILE) continue;
    const stat = fs.statSync(path.join(root, rel));
    stamps[rel] = { size: stat.size, mtimeMs: stat.mtimeMs };
  }
  return stamps;
}

function stampMatches(stamp, stat) {
  return stamp.size === stat.size && Math.abs(stamp.mtimeMs - stat.mtimeMs) <= STAMP_MARGIN_MS;
}

/** Records what a build shipped with, so a later update can tell it from the player's files. */
function writeManifest(dir) {
  fs.writeFileSync(path.join(dir, MANIFEST_FILE), JSON.stringify(stampsFor(dir)));
}

function readManifest(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, MANIFEST_FILE), "utf8"));
  } catch {
    return null;
  }
}

/** Installs from before manifests get the date-based rules, so they need a rollback copy. */
function hasManifest(dir) {
  return readManifest(dir) !== null;
}

/** Room for the old install to be kept beside the new one, with a margin. */
function hasRollbackRoom(dir) {
  const disk = fs.statfsSync(path.dirname(dir));
  const free = Number(disk.bavail) * Number(disk.bsize);
  const used = listFiles(dir).reduce((sum, rel) => sum + fs.statSync(path.join(dir, rel)).size, 0);
  return free > used * 2 + 5 * 1024 * 1024 * 1024;
}

/**
 * Copies the player's files from the old install into the new one, returning
 * the count. With a manifest this is exact: a shipped file left untouched is
 * dropped, which also removes what a release deleted. Installs from before
 * manifests fall back to comparing dates once.
 */
function carryPlayerFiles(previousDir, newDir, installedAtMs) {
  const manifest = readManifest(previousDir);
  let carried = 0;
  for (const rel of listFiles(previousDir)) {
    if (rel === MANIFEST_FILE) continue;
    const source = path.join(previousDir, rel);
    const dest = path.join(newDir, rel);
    const stat = fs.statSync(source);
    let keep;
    if (manifest) {
      const stamp = manifest[rel];
      keep = !stamp || (!stampMatches(stamp, stat) && !CODE_FILE.test(rel));
    } else {
      keep = !fs.existsSync(dest) ||
        (Number.isFinite(installedAtMs) && !CODE_FILE.test(rel) && stat.mtimeMs > installedAtMs + INSTALL_GRACE_MS);
    }
    if (!keep) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest);
    carried++;
  }
  return carried;
}

// A manual reinstall can be a repair. Keep local saves and preferences without
// reintroducing old executables, downloaded mods or launcher metadata. Work in
// staging so a failed copy leaves the previous install in place.
function preserveEditionData(previousDir, stagingDir) {
  const manifest = readManifest(previousDir);
  for (const rel of listFiles(previousDir)) {
    const name = path.basename(rel);
    if (!/\.(?:sav|save|plr|pl2|csg|mm7|ini|cfg)$/i.test(name) &&
        !/^(?:config|settings|preferences|bindings|controls)\.(?:json|xml)$/i.test(name)) continue;
    const portable = rel.split(path.sep).join("/");
    const source = checkedPath(previousDir, portable);
    const stat = fs.statSync(source);
    const stamp = manifest?.[rel];
    if (stamp && stampMatches(stamp, stat)) continue;
    const dest = checkedPath(stagingDir, portable);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    // Never write through a hard link to another installed edition.
    replaceModFile(source, dest, stat.mtimeMs);
  }
}

function replaceModFile(source, dest, mtimeMs) {
  // Keep the installed file intact if copying runs out of room or is
  // interrupted. Rename within the same directory only after a complete copy;
  // a locked destination must fail without deleting the current file.
  const temporary = path.join(path.dirname(dest), `.playbound-mod-write-${crypto.randomUUID()}.tmp`);
  let cleanup = true;
  try {
    try { fs.copyFileSync(source, temporary, fs.constants.COPYFILE_EXCL); }
    catch (error) {
      if (error.code === "EEXIST") cleanup = false;
      throw error;
    }
    if (Number.isFinite(mtimeMs)) {
      const time = new Date(mtimeMs);
      fs.utimesSync(temporary, time, time);
    }
    fs.renameSync(temporary, dest);
  } finally {
    if (cleanup) fs.rmSync(temporary, { force: true });
  }
}

/**
 * Lays an unpacked mod over its target folder and returns the new stamps. With
 * the previous stamps, a file the player edited is left alone and a file the
 * new release dropped is removed.
 */
function mergeModFiles(unpackedDir, targetDir, previousStamps) {
  const incoming = listFiles(unpackedDir);
  const incomingSet = new Set(incoming);
  for (const rel of new Set([...incoming, ...Object.keys(previousStamps || {})])) {
    checkedPath(targetDir, rel.split(path.sep).join("/"));
  }
  for (const rel of incoming) checkedPath(unpackedDir, rel.split(path.sep).join("/"));
  const stamps = {};
  const edited = (rel, stat) => previousStamps?.[rel] && !stampMatches(previousStamps[rel], stat) && !CODE_FILE.test(rel);
  for (const rel of incoming) {
    const dest = path.join(targetDir, rel);
    if (fs.existsSync(dest) && edited(rel, fs.statSync(dest))) {
      stamps[rel] = previousStamps[rel];
      continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    replaceModFile(path.join(unpackedDir, rel), dest);
    const stat = fs.statSync(dest);
    stamps[rel] = { size: stat.size, mtimeMs: stat.mtimeMs };
  }
  for (const rel of Object.keys(previousStamps || {})) {
    if (incomingSet.has(rel)) continue;
    const dest = path.join(targetDir, rel);
    if (fs.existsSync(dest) && stampMatches(previousStamps[rel], fs.statSync(dest))) fs.rmSync(dest, { force: true });
  }
  return stamps;
}

const ROLLBACK_MANIFEST = ".playbound-mod-rollback.json";

/** Reject ambiguous Windows paths even when validating on another platform. */
function safeRel(rel) {
  if (typeof rel !== "string" || !rel || /[\\:\x00]/.test(rel) || path.isAbsolute(rel)) return null;
  const parts = rel.split("/");
  if (parts.some(part => !part || part === "." || part === ".." || /[. ]$/.test(part))) return null;
  return rel;
}

/** Inspect every existing component, including the root's ancestors (junctions too). */
function checkedPath(root, rel) {
  if (!safeRel(rel)) throw new Error(`Unsafe mod path: ${rel}`);
  const full = path.resolve(root, rel);
  const parsed = path.parse(full);
  let current = parsed.root;
  const parts = full.slice(parsed.root.length).split(path.sep);
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    let stat;
    try { stat = fs.lstatSync(current); } catch (err) {
      if (err.code === "ENOENT") continue;
      throw err;
    }
    if (stat.isSymbolicLink() || (i < parts.length - 1 ? !stat.isDirectory() : !stat.isFile())) {
      throw new Error(`Unsafe mod file: ${current}`);
    }
  }
  return full;
}

function fileHash(file) {
  let fd;
  try { fd = fs.openSync(file, "r"); }
  catch (err) { if (err.code === "ENOENT") return null; throw err; }
  try {
    // Mod archives can be gigabytes; hash with fixed memory, including short reads.
    const buffer = Buffer.allocUnsafe(64 * 1024);
    const hash = crypto.createHash("sha256");
    let length;
    while ((length = fs.readSync(fd, buffer, 0, buffer.length, null)) !== 0) {
      hash.update(buffer.subarray(0, length));
    }
    return hash.digest("hex");
  } finally {
    fs.closeSync(fd);
  }
}

/** Persist both backup integrity and the expected merge result before changing the target. */
function snapshotModFiles(unpackedDir, targetDir, previousStamps, rollbackDir) {
  // Backup writes must never overlap the installed game or the unpacked release.
  const overlaps = (a, b) => {
    const rel = path.relative(path.resolve(a), path.resolve(b));
    return !rel || (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep));
  };
  for (const dir of [targetDir, unpackedDir]) {
    if (overlaps(dir, rollbackDir) || overlaps(rollbackDir, dir)) throw new Error("Mod backup folders overlap");
  }
  const incoming = listFiles(unpackedDir).map(rel => rel.split(path.sep).join("/"));
  const incomingSet = new Set(incoming);
  const saved = [];
  const added = [];
  const files = Object.create(null);
  const metadata = checkedPath(rollbackDir, ROLLBACK_MANIFEST);
  for (const rel of new Set([...incoming, ...Object.keys(previousStamps || {}).map(rel => rel.split(path.sep).join("/"))])) {
    if (rel.toLowerCase() === ROLLBACK_MANIFEST) throw new Error("Reserved rollback filename");
    const source = checkedPath(targetDir, rel);
    const dest = checkedPath(rollbackDir, rel);
    const before = fileHash(source);
    if (before === null && !incomingSet.has(rel)) continue;
    const stamp = previousStamps?.[rel] || previousStamps?.[rel.split("/").join(path.sep)];
    const stat = before === null ? null : fs.statSync(source);
    let after = null;
    if (incomingSet.has(rel)) {
      after = stamp && stat && !stampMatches(stamp, stat) && !CODE_FILE.test(rel)
        ? before : fileHash(checkedPath(unpackedDir, rel));
    } else if (stat && !stampMatches(stamp, stat)) after = before;
    // Record the actual pre-update time, including deliberate player edits.
    // A copied backup receives a fresh filesystem timestamp.
    files[rel] = { before, after, mtimeMs: stat?.mtimeMs };
    if (before !== null) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(source, dest);
      saved.push(rel);
    } else if (incomingSet.has(rel)) added.push(rel);
  }
  fs.mkdirSync(rollbackDir, { recursive: true });
  fs.writeFileSync(metadata, JSON.stringify({ version: 1, files }));
  return { saved, added };
}

/** Validate the entire backup first; leave post-update edits and deletions alone. */
function restoreModFiles({ dir: rollbackDir, saved = [], added = [] }, targetDir) {
  const manifest = JSON.parse(fs.readFileSync(checkedPath(rollbackDir, ROLLBACK_MANIFEST), "utf8"));
  if (manifest?.version !== 1 || !manifest.files || !Array.isArray(saved) || !Array.isArray(added)) {
    throw new Error("Invalid mod rollback manifest");
  }
  const listed = [...saved, ...added];
  if (new Set(listed).size !== listed.length || listed.length !== Object.keys(manifest.files).length) {
    throw new Error("Incomplete mod rollback manifest");
  }
  const operations = [];
  let preserved = 0;
  for (const rel of listed) {
    const entry = Object.hasOwn(manifest.files, rel) && manifest.files[rel];
    const hashValid = hash => hash === null || (typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash));
    if (!entry || !hashValid(entry.before) || !hashValid(entry.after) || saved.includes(rel) !== (entry.before !== null)) {
      throw new Error(`Invalid rollback entry: ${rel}`);
    }
    const source = checkedPath(rollbackDir, rel);
    const dest = checkedPath(targetDir, rel);
    if (entry.before !== null && fileHash(source) !== entry.before) throw new Error(`Missing or corrupt mod backup: ${rel}`);
    const current = fileHash(dest);
    if (current === entry.before) continue; // Also supports retrying a partially completed restore.
    if (current !== entry.after) { preserved++; continue; }
    operations.push({ source, dest, remove: entry.before === null, mtimeMs: entry.mtimeMs });
  }
  for (const { source, dest, remove, mtimeMs } of operations) {
    if (remove) fs.rmSync(dest, { force: true });
    else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      replaceModFile(source, dest, mtimeMs);
    }
  }
  return { restored: operations.length, preserved };
}

module.exports = {
  preserveEditionData,
  compareVersions, hasManifest, hasRollbackRoom, carryPlayerFiles, mergeModFiles, restoreModFiles, snapshotModFiles, writeManifest, isComparableVersion, modUpdateAction, normalizedVersion, shouldUpdateEdition };
