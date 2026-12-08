const fs = require("node:fs");
const path = require("node:path");

/** Controls existing backups only. Settlement owns restoration, state and cleanup.
 * isBusy must include launch preparation, running games and queued/active writes.
 * settle must be synchronous so its guard and file mutation cannot interleave.
 */
function createModRollbackControl({ loadState, rollbackRoot, isBusy, settle, openPath }) {
  for (const fn of [loadState, rollbackRoot, isBusy, settle, openPath]) {
    if (typeof fn !== "function") throw new TypeError("Missing mod rollback dependency");
  }
  function read(slug) {
    if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(slug)) {
      throw new Error("Invalid mod identity.");
    }
    const record = loadState().__mods__?.[slug];
    const backup = record?.rollback;
    let available = false;
    if (backup) {
      const root = path.resolve(rollbackRoot());
      const dir = path.resolve(root, slug);
      if (typeof backup.dir === "string" && path.resolve(backup.dir) === dir) {
        try {
          // Refuse junctions along the entire path, including a redirected root.
          let cursor = dir;
          available = true;
          while (true) {
            const stat = fs.lstatSync(cursor);
            if (!stat.isDirectory() || stat.isSymbolicLink()) { available = false; break; }
            const parent = path.dirname(cursor);
            if (parent === cursor) break;
            cursor = parent;
          }
        } catch { available = false; }
      }
    }
    const busy = Boolean(isBusy(slug, record?.baseGameSlug));
    const needsReview = Boolean(backup?.needsReview);
    const status = {
      hasBackup: Boolean(backup), available, busy, needsReview,
      accepted: Boolean(backup?.accepted),
      fromVersion: backup?.fromVersion || null,
      toVersion: backup?.toVersion || null,
      canRollback: available && !busy && !needsReview,
      canOpenBackup: available && !busy,
    };
    return { status, backup };
  }
  return {
    status(slug) { return read(slug).status; },
    rollback(slug) {
      const { status } = read(slug);
      if (status.busy) throw new Error("Close the game and wait for installs or updates to finish before rolling back.");
      if (!status.available) throw new Error("The saved mod backup is unavailable. No files were changed.");
      if (status.needsReview) throw new Error("Player-changed files need review. Open the backup to inspect them.");
      const result = settle(slug, true, { manual: true });
      if (!["restored", "needs-review"].includes(result?.status)) throw new Error("Mod recovery did not finish. Refresh the backup status before retrying.");
      return { ...read(slug).status, outcome: result.status, restored: result.restored ?? null, preserved: result.preserved ?? null };
    },
    async openBackup(slug) {
      const { status, backup } = read(slug);
      if (status.busy) throw new Error("Wait for the game, install or update to finish before opening the backup.");
      if (!status.available) throw new Error("The saved mod backup is unavailable.");
      const error = await openPath(backup.dir);
      if (error) throw new Error("Could not open the mod backup folder.");
      return { opened: true };
    },
  };
}

module.exports = { createModRollbackControl };
