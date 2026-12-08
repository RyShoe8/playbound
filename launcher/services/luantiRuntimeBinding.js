'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createLuantiSaveData } = require('./luantiSaveDataAdapter');
const buildIdentity = require('./luantiPortableIdentity');

// Selected by capability, never by a game-slug special case. This descriptor
// identifies the reviewed RUN_IN_PLACE Windows ZIP, not arbitrary Luanti builds.
const CAPABILITY = 'luanti-worlds';
const DISTRIBUTION = 'luanti-5.18.1-win64-zip';
function reject() { throw Object.assign(new Error('Luanti runtime binding unavailable or changed'), { code: 'LUANTI_RUNTIME' }); }
function regular(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) reject();
  return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':');
}
function unlinked(dir) {
  for (let cursor = path.resolve(dir);;) {
    const stat = fs.lstatSync(cursor);
    if (!stat.isDirectory() || stat.isSymbolicLink()) reject();
    const next = path.dirname(cursor); if (next === cursor) return; cursor = next;
  }
}
function bindRuntime({ descriptor, contextFor, saveData, scratchRoot, withClosedWorlds, assertCurrent,
  validateDependencies }) {
  if (descriptor?.distribution !== DISTRIBUTION || descriptor.version !== 1 ||
      typeof contextFor !== 'function' || typeof assertCurrent !== 'function' ||
      typeof validateDependencies !== 'function' || typeof withClosedWorlds !== 'function') reject();
  function capture() {
    const c = contextFor();
    if (c.platform !== 'win32' || !path.isAbsolute(c.executable || '') ||
        path.basename(c.executable).toLowerCase() !== 'luanti.exe' ||
        path.basename(path.dirname(c.executable)).toLowerCase() !== 'bin') reject();
    // Only ordinary reviewed launch arguments. Never infer a custom world/config.
    const supplied = c.launchArgs;
    if (!Array.isArray(supplied)) reject();
    // The launcher appends a display name. It cannot select a world/config/root,
    // and manual context reconstruction intentionally omits that dynamic value.
    const args = [], seen = new Set();
    for (let i = 0; i < supplied.length; i += 2) {
      const flag = supplied[i], value = supplied[i + 1];
      if (seen.has(flag) || typeof value !== 'string') reject();
      seen.add(flag);
      if (flag === '--gameid' && /^[a-z0-9_-]+$/i.test(value)) args.push(flag, value);
      else if (!(flag === '--name' && value.length > 0 && value.length <= 256 && !/[\x00-\x1f]/.test(value))) reject();
    }
    const installRoot = path.dirname(path.dirname(c.executable));
    unlinked(installRoot); unlinked(path.dirname(c.executable));
    const marker = path.join(installRoot, 'builtin', 'init.lua'); unlinked(path.dirname(marker));
    return { installRoot, worldsRoot: path.join(installRoot, 'worlds'), executable: c.executable,
      identity: regular(c.executable), marker: regular(marker), args: JSON.stringify(args), selectedGameId: args.length ? args[1] : null };
  }
  const bound = capture();
  buildIdentity.assertReviewedExecutable(bound.executable);
  const dependencyIdentities = new Map();
  const check = () => {
    assertCurrent(); if (JSON.stringify(capture()) !== JSON.stringify(bound)) reject();
    for (const [file, expected] of dependencyIdentities) {
      try { unlinked(path.dirname(file)); if (regular(file) !== expected) reject(); }
      catch { throw new Error('Luanti installed dependency changed during save operation'); }
    }
  };
  const adapter = createLuantiSaveData({ saveData, scratchRoot, withClosedWorlds, assertCurrent: check, selectedGameId: bound.selectedGameId,
    resolveWorldsRoot: async () => { check(); return bound.worldsRoot; },
    validateDependencies: async dependencies => {
      check();
      // World gameid, not the edition name, owns its content. Every world must
      // have its installed game and positively validated enabled mod closure.
      try {
        const game = path.join(bound.installRoot, 'games', dependencies.gameId);
        unlinked(game);
        const config = path.join(game, 'game.conf'), identity = regular(config);
        if (dependencyIdentities.has(config) && dependencyIdentities.get(config) !== identity) return false;
        dependencyIdentities.set(config, identity);
      } catch { return false; }
      const valid = await validateDependencies({ ...dependencies, installRoot: bound.installRoot });
      check(); return valid === true;
    } });
  return Object.freeze({ adapter, directory: bound.worldsRoot, assertCurrent: check, capability: CAPABILITY, selectedGameId: bound.selectedGameId });
}
module.exports = { bindRuntime, CAPABILITY, DISTRIBUTION };
