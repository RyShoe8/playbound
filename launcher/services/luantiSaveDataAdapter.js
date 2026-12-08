// Adapter over the real SaveData service. Runtime binding/lifecycle stay caller-owned.
const fs = require('node:fs/promises');
const path = require('node:path');
const worlds = require('./luantiWorldSaves');
function createLuantiSaveData({ saveData, scratchRoot, withClosedWorlds, resolveWorldsRoot, validateDependencies, assertCurrent, selectedGameId = null }) {
  if (!saveData || typeof withClosedWorlds !== 'function' || typeof resolveWorldsRoot !== 'function' ||
      typeof validateDependencies !== 'function' || typeof assertCurrent !== 'function' || !path.isAbsolute(scratchRoot)) throw new Error('Luanti adapter requires trusted runtime and lifecycle bindings');
  async function run(slug, edition, requestedRoot, options, action) {
    if (options?.filter || options?.only) throw new Error('Luanti adapter owns its payload projection');
    const check = () => { assertCurrent(); options?.assertCurrent?.(); };
    return withClosedWorlds(async () => {
      check();
      const resolved = await resolveWorldsRoot({ slug, edition });
      if (!resolved || !path.isAbsolute(resolved) || path.resolve(resolved) !== path.resolve(requestedRoot)) throw new Error('Luanti runtime world root is not bound');
      // scratchRoot is caller-owned, never a game directory or the snapshot store.
      const scratch = await fs.mkdtemp(path.join(scratchRoot, 'luanti-'));
      try {
        const projection = path.join(scratch, 'worlds');
        const bindings = { worldsRoot: resolved, withClosedWorlds: work => work(), validateDependencies, selectedGameId };
        await worlds.stageSnapshot({ ...bindings, stagingRoot: projection });
        check();
        return await action({ projection, bindings, check });
      } finally { await fs.rm(scratch, { recursive: true, force: true }); }
    });
  }
  return {
    snapshot(slug, edition, root, options = {}) {
      return run(slug, edition, root, options, async ({ projection, check }) => {
        const result = await saveData.snapshot(slug, edition, projection, { ...options, assertCurrent: check });
        check(); return result;
      });
    },
    restore(slug, edition, root, snapshotId, options = {}) {
      return run(slug, edition, root, options, async ({ projection, bindings, check }) => {
        // SaveData makes its safety snapshot from sanitized CURRENT data, not raw worlds.
        // It restores only into disposable scratch; validation precedes live mutation.
        const result = await saveData.restore(slug, edition, projection, snapshotId, { ...options, assertCurrent: check });
        const applied = await worlds.withRestorePlan({ ...bindings, archiveRoot: projection }, plan => worlds.applyRestorePlan(plan, check));
        return { ...result, files: applied.files };
      });
    },
    list: (...args) => saveData.list(...args),
    prune: (...args) => saveData.prune(...args),
    gameRoot: (...args) => saveData.gameRoot(...args),
  };
}
module.exports = { createLuantiSaveData };
