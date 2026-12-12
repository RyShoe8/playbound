"use strict";

const fs = require("node:fs");
const path = require("node:path");

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const UUID = "[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}";
const SNAPSHOT = new RegExp(`^([a-z0-9][a-z0-9._-]{0,119})\\.snapshot-${UUID}(?:\\.(?:staging|retired)-${UUID})?$`, "i");
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const identity = value => process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);

function unlinkedDirectory(dir) {
  for (let cursor = dir; ; cursor = path.dirname(cursor)) {
    const stat = fs.lstatSync(cursor);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    if (path.dirname(cursor) === cursor) return true;
  }
}

// Bound startup work; do not descend through links or erase recently edited data.
function oldUnlinkedTree(dir, cutoff, budget) {
  if (--budget.remaining < 0) return false;
  const stat = fs.lstatSync(dir);
  if (stat.isSymbolicLink() || stat.mtimeMs > cutoff) return false;
  if (stat.isFile()) return stat.nlink === 1;
  if (!stat.isDirectory()) return false;
  for (const name of fs.readdirSync(dir)) {
    if (!oldUnlinkedTree(path.join(dir, name), cutoff, budget)) return false;
  }
  return true;
}

/** Run synchronously once at startup, before installs/updates can start.
 * Never use this while an installer is staging an unpublished recovery copy.
 * Missing/corrupt state, legacy directories and unknown mods are preserved.
 */
function cleanupModRollbackOrphans({ root, state, now = Date.now() }) {
  const result = { removed: 0, skipped: 0 };
  if (!object(state?.__mods__) || !Number.isFinite(now) || typeof root !== "string" || !path.isAbsolute(root)) return result;
  const mods = state.__mods__;
  const references = [];
  for (const record of Object.values(mods)) {
    if (!object(record)) return result;
    if (typeof record.dir === "string" && path.isAbsolute(record.dir)) references.push(identity(record.dir));
    if (record.rollback != null) {
      if (!object(record.rollback) || typeof record.rollback.dir !== "string" || !path.isAbsolute(record.rollback.dir)) return result;
      references.push(identity(record.rollback.dir));
    }
  }
  try {
    if (!unlinkedDirectory(root)) return result;
    const budget = { remaining: 10000 };
    for (const name of fs.readdirSync(root)) {
      if (result.removed >= 20 || budget.remaining <= 0) break;
      const match = SNAPSHOT.exec(name);
      const record = match && mods[match[1]];
      if (!record || typeof record.dir !== "string" || !path.isAbsolute(record.dir)) continue;
      const dir = path.resolve(root, name);
      if (path.dirname(dir) !== path.resolve(root)) continue;
      const candidate = identity(dir);
      // Preserve ancestors/descendants too: malformed legacy state must not
      // turn a still-referenced recovery copy into an orphan.
      if (references.some(ref => ref === candidate || ref.startsWith(candidate + path.sep) || candidate.startsWith(ref + path.sep))) {
        result.skipped++;
        continue;
      }
      try {
        if (!oldUnlinkedTree(dir, now - RETENTION_MS, budget)) { result.skipped++; continue; }
        fs.rmSync(dir, { recursive: true });
        result.removed++;
      } catch { result.skipped++; }
    }
  } catch { /* Missing/unreadable roots do not interrupt launcher startup. */ }
  return result;
}

module.exports = { cleanupModRollbackOrphans, RETENTION_MS };
