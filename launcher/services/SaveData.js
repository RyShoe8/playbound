/**
 * SaveData — snapshotting and restoring a game's save files.
 *
 * The engine underneath cloud saves. Kept deliberately separate from any
 * upload/download concern so the dangerous half — touching files a player
 * cannot replace — can be reasoned about and tested on its own.
 *
 * Three rules shape everything here, because a save-sync bug is worse than no
 * save sync at all:
 *
 *   1. Restoring never destroys. The current saves are snapshotted first, so
 *      "restore the wrong one" is always undoable.
 *   2. Snapshots are immutable and versioned. Nothing overwrites a snapshot in
 *      place; a bad game write cannot corrupt history retroactively.
 *   3. Nothing is written outside the snapshot root or the save directory the
 *      registry named. Paths from archives are validated before extraction.
 *
 * Snapshots live under userData/saves/<gameKey>/<timestamp>/ as plain copied
 * files rather than an archive, so a player can always recover by hand with a
 * file manager even if PlayBound will not start.
 */
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const { storageEditionFor, checkSaveOwnership, assertSteamSnapshotOwner } = require("./steamAccountSaves");
const { measureFiltered, copyFiltered, restoreFiltered } = require("./filteredSaves");

/** Keep this many snapshots per game before pruning the oldest. */
const DEFAULT_KEEP = 10;

/** Ignore caches and logs — they bloat snapshots and are never worth restoring. */
const SKIP_ENTRIES = new Set([
  "cache",
  "caches",
  "logs",
  "log",
  "crashes",
  "crashreports",
  "temp",
  "tmp",
  ".git",
]);

function normalize(p) {
  return path.resolve(String(p || ""));
}

/** True when `child` is inside `root` (or is `root`). */
function isInside(child, root) {
  const rel = path.relative(normalize(root), normalize(child));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/**
 * Directories a save location must never resolve to.
 *
 * Save paths are per-game data, and a wrong one is the single most damaging
 * mistake this module could make: snapshotting a home directory would copy
 * gigabytes, and restoring over one would overwrite unrelated files. A bad
 * path normally just yields "no-saves", but a path that resolves to something
 * real and wrong would not, so the obvious roots are refused outright.
 */
function isDangerousRoot(dir) {
  const full = normalize(dir);
  const home = normalize(require("os").homedir());
  const candidates = [
    home,
    process.env.APPDATA,
    process.env.LOCALAPPDATA,
    process.env.USERPROFILE,
    process.env.PROGRAMFILES,
    process.env["ProgramFiles(x86)"],
    path.join(home, "Documents"),
    path.join(home, "Documents", "My Games"),
  ]
    .filter(Boolean)
    .map(normalize);

  if (candidates.some((c) => c === full)) return true;
  // A drive root or filesystem root.
  return path.dirname(full) === full;
}

/** A filesystem-safe key for a game+edition pair. */
function snapshotKey(gameSlug, editionSlug) {
  const raw = `${gameSlug}__${editionSlug || "official"}`;
  return raw.replace(/[^a-z0-9_.-]/gi, "_");
}

/**
 * Snapshot ids sort lexicographically in chronological order.
 *
 * ISO with the colons removed: filesystem-safe on Windows and still sortable
 * as text, which keeps "newest" a string comparison rather than a stat call
 * per directory.
 */
function newSnapshotId(now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  return `${stamp}-${crypto.randomBytes(4).toString("hex")}`;
}

function isSafeSnapshotId(snapshotId) {
  const id = String(snapshotId || "");
  return /^[0-9A-Za-z._-]+$/.test(id) && !id.includes("..");
}

async function pathExists(p) {
  try {
    await fsp.access(p);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

/**
 * Total size of a tree, in bytes, applying the same skip rules as the copy.
 *
 * Measured before copying rather than after: discovering a save is too large
 * only once four gigabytes are already on disk defeats the point of a limit.
 * Stops early once `limitBytes` is exceeded, so an enormous directory costs a
 * partial walk rather than a full one.
 */
async function measureTree(dir, { skip = SKIP_ENTRIES, limitBytes = Infinity, only = null } = {}) {
  let total = 0;
  async function walk(current) {
    if (total > limitBytes) return;
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (total > limitBytes) return;
      if (skip.has(entry.name.toLowerCase())) continue;
      if (current === dir && only && !matchesOnly(only, entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        try {
          total += (await fsp.stat(full)).size;
        } catch {
          /* unreadable file: ignore rather than fail the measurement */
        }
      }
    }
  }
  await walk(dir);
  return total;
}

/** Recursively copy `from` into `to`, skipping caches. Returns files copied. */
/**
 *  limits the copy to named files at the top level.
 *
 * For games that keep their save beside the executable, the directory also
 * holds megabytes of unchanging game data. Copying all of it into every
 * snapshot would be wasteful locally and expensive in the cloud, so those
 * entries name the handful of files a session actually writes.
 */
async function copyTree(from, to, { skip = SKIP_ENTRIES, only = null } = {}) {
  let count = 0;
  let bytes = 0;
  const entries = await fsp.readdir(from, { withFileTypes: true });
  await fsp.mkdir(to, { recursive: true });
  for (const entry of entries) {
    if (skip.has(entry.name.toLowerCase())) continue;
    // An allowlist applies to this level only, and never recurses.
    if (only && !matchesOnly(only, entry.name)) continue;
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) {
      const nested = await copyTree(src, dest, { skip });
      count += nested.files;
      bytes += nested.bytes;
    } else if (entry.isFile()) {
      await fsp.copyFile(src, dest);
      count += 1;
      try {
        bytes += (await fsp.stat(dest)).size;
      } catch {
        /* size is informational */
      }
    }
    // Symlinks are intentionally skipped: following one could copy from, or
    // later write to, somewhere outside the save directory entirely.
  }
  return { files: count, bytes };
}

function normalizeOnly(only) {
  if (only == null) return null;
  if (!Array.isArray(only) || !only.length || only.some(n => typeof n !== "string" || !n || n === "." || n === ".." || /[\\/:\0]/.test(n) || n.toLowerCase() === ".playbound-snapshot.json")) {
    throw new Error("Invalid save file allowlist");
  }
  return new Set(only.map(n => n.toLowerCase()));
}

function matchesOnly(only, name) {
  return [...only].some(pattern => {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
    return new RegExp(`^${escaped}$`, "i").test(name);
  });
}

/** Replace only catalog-named entries; unrelated executable/assets never move. */
async function restoreSelected(from, target, onlySet, assertCurrent = () => {}) {
  await assertCurrent();
  await fsp.mkdir(target, { recursive: true });
  const staging = await fsp.mkdtemp(path.join(path.dirname(target), ".pb-save-restore-"));
  const backup = await fsp.mkdtemp(path.join(path.dirname(target), ".pb-save-backup-"));
  const moved = [];
  const installed = [];
  let rollbackFailed = false;
  try {
    const { files } = await copyTree(from, staging, { only: onlySet, skip: new Set([...SKIP_ENTRIES, ".playbound-snapshot.json"]) });
    if (!files) throw new Error("The snapshot contains no matching save files");
    for (const name of await fsp.readdir(target)) {
      if (!matchesOnly(onlySet, name)) continue;
      await assertCurrent();
      await fsp.rename(path.join(target, name), path.join(backup, name));
      moved.push(name);
    }
    for (const name of await fsp.readdir(staging)) {
      await assertCurrent();
      await fsp.rename(path.join(staging, name), path.join(target, name));
      installed.push(name);
    }
    await assertCurrent();
    return files;
  } catch (error) {
    try {
      for (const name of installed) await fsp.rm(path.join(target, name), { recursive: true, force: true });
      for (const name of moved) await fsp.rename(path.join(backup, name), path.join(target, name));
    } catch {
      rollbackFailed = true;
      throw new Error(`Restore could not complete. Original saves are preserved in ${backup}`);
    }
    throw error;
  } finally {
    // Both directories were freshly created next to the validated save root.
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    if (!rollbackFailed) await fsp.rm(backup, { recursive: true, force: true }).catch(() => {});
  }
}

function createSaveData({ snapshotRoot }) {
  const root = normalize(snapshotRoot);

  function gameRoot(gameSlug, editionSlug, { owner = null } = {}) {
    return path.join(root, snapshotKey(gameSlug, storageEditionFor(editionSlug, owner)));
  }

  /**
   * Copy a game's current saves into a new immutable snapshot.
   *
   * `reason` is recorded so history is readable later — a snapshot taken to
   * protect a restore reads differently from one the player asked for.
   */
  async function snapshot(
    gameSlug,
    editionSlug,
    saveDir,
    { reason = "manual", now = new Date(), maxSnapshotMb = null, only = null, filter = null, owner = null, assertCurrent = null, beforeAssert = null } = {}
  ) {
    await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
    const source = normalize(saveDir);
    const onlySet = normalizeOnly(only);
    if (isDangerousRoot(source)) {
      // A registry mistake, not a player problem — refuse loudly rather than
      // snapshotting someone's entire home directory.
      return { status: "unsafe-path", saveDir: source };
    }
    if (!(await pathExists(source))) {
      return { status: "no-saves", saveDir: source };
    }
    const stat = await fsp.stat(source);
    if (!stat.isDirectory()) return { status: "no-saves", saveDir: source };

    if (maxSnapshotMb != null && Number.isFinite(maxSnapshotMb)) {
      const limitBytes = maxSnapshotMb * 1024 * 1024;
      const size = filter ? await measureFiltered(source, filter, limitBytes) : await measureTree(source, { limitBytes, only: onlySet });
      if (size > limitBytes) {
        // Reported rather than thrown: an oversized save is a normal outcome
        // for sandbox games, not an error the player did something to cause.
        return {
          status: "too-large",
          saveDir: source,
          bytes: size,
          limitBytes,
        };
      }
    }

    const id = newSnapshotId(now);
    const dest = path.join(gameRoot(gameSlug, editionSlug, { owner }), id);
    // Never let a crafted slug escape the snapshot root.
    if (!isInside(dest, root)) throw new Error("Refusing to write a snapshot outside the save root");

    let captured;
    await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
    try { captured = filter ? await copyFiltered(source, dest, filter) : await copyTree(source, dest, { only: onlySet }); }
    catch (error) { await fsp.rm(dest, { recursive: true, force: true }).catch(() => {}); throw error; }
    try { await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert); }
    catch (error) { await fsp.rm(dest, { recursive: true, force: true }); throw error; }
    const { files, bytes } = captured;
    if (files === 0) {
      // An empty snapshot is noise in the history and would happily overwrite
      // real saves if restored, so it is removed rather than recorded.
      await fsp.rm(dest, { recursive: true, force: true });
      return { status: "no-saves", saveDir: source };
    }

    await fsp.writeFile(
      path.join(dest, ".playbound-snapshot.json"),
      JSON.stringify(
        { id, gameSlug, editionSlug: editionSlug || "official", reason, files, bytes, createdAt: now.toISOString(), ...(owner ? { owner } : {}), filter, only: onlySet ? [...onlySet] : null },
        null,
        2
      ),
      "utf8"
    );

    return { status: "captured", id, files, bytes, dir: dest };
  }

  /** Snapshots for a game, newest first. */
  async function list(gameSlug, editionSlug, { owner = null, assertCurrent = null, beforeAssert = null } = {}) {
    await checkSaveOwnership(null, owner, assertCurrent, beforeAssert);
    const dir = gameRoot(gameSlug, editionSlug, { owner });
    if (!(await pathExists(dir))) return [];
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    const snapshots = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      let meta = null;
      try {
        meta = JSON.parse(
          await fsp.readFile(path.join(dir, entry.name, ".playbound-snapshot.json"), "utf8")
        );
      } catch {
        // A snapshot without readable metadata is still restorable; surface it
        // rather than hiding a directory the player can see on disk.
        meta = { id: entry.name };
      }
      if (owner || meta.owner) {
        try { assertSteamSnapshotOwner(meta.owner, owner); } catch { continue; }
      }
      snapshots.push({ ...meta, id: meta.id || entry.name, dir: path.join(dir, entry.name) });
    }
    await checkSaveOwnership(null, owner, assertCurrent, beforeAssert);
    return snapshots.sort((a, b) => String(b.id).localeCompare(String(a.id)));
  }

  /**
   * Replace the live saves with a snapshot's contents.
   *
   * Takes a safety snapshot of whatever is currently there first, so this is
   * always reversible — the single most important behaviour in this file.
   */
  async function restore(gameSlug, editionSlug, saveDir, snapshotId, { now = new Date(), only = null, filter = null, owner = null, assertCurrent = null, beforeAssert = null } = {}) {
    await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
    const target = normalize(saveDir);
    if (isDangerousRoot(target)) {
      throw new Error("Refusing to restore into a system or home directory");
    }
    if (!isSafeSnapshotId(snapshotId)) {
      throw new Error("Refusing to restore from an invalid snapshot id");
    }
    const from = path.join(gameRoot(gameSlug, editionSlug, { owner }), snapshotId);
    if (!isInside(from, root)) throw new Error("Refusing to restore from outside the save root");
    if (!(await pathExists(from))) throw new Error(`Snapshot ${snapshotId} not found`);
    let savedOwner = null;
    try { savedOwner = JSON.parse(await fsp.readFile(path.join(from, ".playbound-snapshot.json"), "utf8")).owner || null; }
    catch { if (owner) throw new Error("Steam snapshot ownership metadata is missing"); }
    if (owner || savedOwner) assertSteamSnapshotOwner(savedOwner, owner);
    if (!only) {
      try { only = JSON.parse(await fsp.readFile(path.join(from, ".playbound-snapshot.json"), "utf8")).only || null; }
      catch { /* Legacy snapshots have no metadata allowlist. */ }
    }
    if (!filter) {
      try { filter = JSON.parse(await fsp.readFile(path.join(from, ".playbound-snapshot.json"), "utf8")).filter || null; }
      catch { /* Legacy snapshots have no filter. */ }
    }
    await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
    const onlySet = normalizeOnly(only);

    const safety = await snapshot(gameSlug, editionSlug, target, {
      reason: `pre-restore:${snapshotId}`,
      now,
      only,
      filter,
      owner,
      assertCurrent,
      beforeAssert,
    });

    await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
    if (filter) {
      const files = await restoreFiltered(from, target, filter, () => checkSaveOwnership(filter, owner, assertCurrent, beforeAssert));
      return { status: "restored", restored: snapshotId, files, safetySnapshot: safety.status === "captured" ? safety.id : null };
    }
    if (onlySet) {
      const files = await restoreSelected(from, target, onlySet, () => checkSaveOwnership(filter, owner, assertCurrent, beforeAssert));
      return { status: "restored", restored: snapshotId, files, safetySnapshot: safety.status === "captured" ? safety.id : null };
    }

    const staging = `${target}.playbound-restore-staging`;
    const backup = `${target}.playbound-restore-old`;
    await fsp.rm(staging, { recursive: true, force: true });
    await fsp.rm(backup, { recursive: true, force: true });
    const { files } = await copyTree(from, staging, {
      // The metadata file belongs to the snapshot, not the game.
      skip: new Set([...SKIP_ENTRIES, ".playbound-snapshot.json"]),
    });
    let moved = false;
    let installed = false;
    try {
      const exists = await pathExists(target);
      await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
      if (exists) { await fsp.rename(target, backup); moved = true; }
      await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
      await fsp.rename(staging, target);
      installed = true;
      await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
    } catch (err) {
      if (installed) await fsp.rm(target, { recursive: true, force: true });
      if (moved) await fsp.rename(backup, target);
      await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
      throw err;
    }
    await fsp.rm(backup, { recursive: true, force: true }).catch(() => {});

    return {
      status: "restored",
      restored: snapshotId,
      files,
      safetySnapshot: safety.status === "captured" ? safety.id : null,
    };
  }

  /** Drop the oldest snapshots beyond `keep`, newest always retained. */
  async function prune(gameSlug, editionSlug, keep = DEFAULT_KEEP, ownership = {}) {
    const snapshots = await list(gameSlug, editionSlug, ownership);
    const excess = snapshots.slice(Math.max(1, keep));
    for (const s of excess) {
      if (!isInside(s.dir, root)) continue;
      await checkSaveOwnership(null, ownership.owner, ownership.assertCurrent, ownership.beforeAssert);
      await fsp.rm(s.dir, { recursive: true, force: true });
    }
    return { removed: excess.map((s) => s.id), kept: snapshots.length - excess.length };
  }

  return { snapshot, list, restore, prune, gameRoot };
}

module.exports = {
  createSaveData,
  isSafeSnapshotId,
  snapshotKey,
  newSnapshotId,
  isInside,
  measureTree,
  SKIP_ENTRIES,
  DEFAULT_KEEP,
};
