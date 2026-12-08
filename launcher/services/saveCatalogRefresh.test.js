"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSaveCatalogRefresh } = require('./saveCatalogRefresh');
// Exercise the production legacy normalizer without loading Electron/main state.
const core = fs.readFileSync(path.join(__dirname, 'main/core.js'), 'utf8');
const runtime = { DEFAULT_EDITION_SLUG: 'official' };
vm.createContext(runtime);
vm.runInContext(core.slice(core.indexOf('function ensureGameInstallRecord(raw)'), core.indexOf('function listEditionEntries')), runtime);
const oldFixes = { saves: { path: '{installDir}/saves', verified: 'Synthetic' } };
function fixture(raw) {
  let state = { game: structuredClone(raw), unrelated: { keep: true } }, writes = 0;
  let remote = {}, offline = false, duringLookup = () => {};
  const refresh = createSaveCatalogRefresh({
    ensureGameInstallRecord: runtime.ensureGameInstallRecord,
    ensureCatalogEntry: async () => ({ fixes: null }),
    resolveEditionForInstall: async () => { duringLookup(state); if (offline) throw Error('offline'); return remote; },
    loadState: () => structuredClone(state),
    saveState: value => { state = value; writes++; },
  });
  return { refresh, state: () => structuredClone(state), writes: () => writes,
    remote: value => { remote = value; }, offline: () => { offline = true; },
    during: fn => { duringLookup = fn; } };
}
function legacy() {
  return { exe: 'C:/Games/julius.exe', dir: 'C:/Games', editionSlug: 'julius',
    editionFixes: structuredClone(oldFixes), launchArgs: ['assets'], connectArgs: ['--example'],
    version: '1.8.0', installedAt: '2026-01-01', custom: { nested: ['preserve'] } };
}
for (const [name, config, expected] of [
  ['explicit disabled policy', { fixes: { saves: false } }, { saves: false }],
  ['removed fixes', {}, null],
  ['explicit null fixes', { fixes: null }, null],
]) {
  test(`legacy refresh persists ${name}, preserves metadata, and keeps revocation offline`, async () => {
    const raw = legacy(), f = fixture(raw);
    f.remote({ installConfig: { playbound_installer: config } });
    await f.refresh('game', 'julius');
    assert.deepEqual(f.state(), { game: { ...raw, editionFixes: expected }, unrelated: { keep: true } });
    assert.equal(f.writes(), 1);
    f.offline(); await f.refresh('game', 'julius');
    assert.deepEqual(f.state().game, { ...raw, editionFixes: expected });
    assert.equal(f.writes(), 1);
  });
}
test('offline legacy refresh retains verified cached policy and every install field', async () => {
  const raw = legacy(), f = fixture(raw); f.offline();
  await f.refresh('game', 'julius');
  assert.deepEqual(f.state().game, raw); assert.equal(f.writes(), 0);
});
test('legacy official edition without explicit edition slug is refreshed in place', async () => {
  const raw = legacy(); delete raw.editionSlug;
  const f = fixture(raw); f.remote(null);
  await f.refresh('game', 'official');
  assert.deepEqual(f.state().game, { ...raw, editionFixes: null });
});
test('refresh cannot borrow a different legacy edition or resurrect removed install', async () => {
  const f = fixture(legacy());
  await f.refresh('game', 'official'); assert.equal(f.writes(), 0);
  f.during(state => { delete state.game; });
  await f.refresh('game', 'julius');
  assert.equal(f.state().game, undefined); assert.equal(f.writes(), 0);
});
test('concurrent Locate prevents stale legacy refresh', async () => {
  const f = fixture(legacy());
  f.during(state => { state.game.exe = 'D:/New/julius.exe'; state.game.dir = 'D:/New'; });
  await f.refresh('game', 'julius');
  assert.equal(f.writes(), 0); assert.deepEqual(f.state().game.editionFixes, oldFixes);
});
test('concurrent unrelated legacy changes survive refresh', async () => {
  const f = fixture(legacy());
  f.during(state => { state.game.custom.nested.push('new'); state.unrelated.keep = 'new'; });
  await f.refresh('game', 'julius');
  assert.equal(f.state().game.editionFixes, null);
  assert.deepEqual(f.state().game.custom.nested, ['preserve', 'new']);
  assert.equal(f.state().unrelated.keep, 'new');
});
test('modern edition refresh preserves summary and sibling edition data', async () => {
  const raw = { ...legacy(), editions: { julius: legacy(), official: { exe: 'C:/Games/c3.exe', editionFixes: oldFixes } } };
  const f = fixture(raw); await f.refresh('game', 'julius');
  const expected = structuredClone(raw); expected.editions.julius.editionFixes = null;
  assert.deepEqual(f.state().game, expected);
  await f.refresh('game', 'julius'); assert.equal(f.writes(), 1);
});
