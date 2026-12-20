const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('reviewed imports retain store launch and controller identity in undoable editions', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const candidates = new Map([
    ['custom-epic-example', { slug: 'custom-epic-example', title: 'Epic example', custom: true, store: 'epic', storeId: 'App', storeNamespace: 'namespace', storeItemId: 'item', exe: 'game.exe', dir: 'game' }],
    ['custom-ea-example', { slug: 'custom-ea-example', title: 'EA example', custom: true, store: 'ea', storeId: 'offer', exe: 'ea.exe', dir: 'ea' }],
  ]);
  let state = {};
  let settings = {};
  const context = { require, fs: { promises: { async access() {} } }, reviewedLibraryCandidates: candidates,
    loadState: () => state, saveState: value => { state = value; },
    loadSettings: () => settings, saveSettings: value => { settings = value; },
    exeOnDisk: record => record?.exe, ensureGameInstallRecord: record => record || { editions: {} },
    syncGameInstallSummary: record => Object.assign(record, record.editions.default),
    scheduleQuietLibrarySyncRetry() {}, win: null,
  };
  vm.createContext(context);
  const start = source.indexOf('function importRecordDigest(');
  const end = source.indexOf('/**', source.indexOf('function addScannedLibraryGames(', start));
  vm.runInContext(source.slice(start, end), context);
  const result = await context.addScannedLibraryGames([...candidates.keys(), 'custom-epic-example']);
  assert.equal(result.added.length, 2);
  assert.equal(settings.lastLibraryImport.length, 2);
  assert.equal(state['custom-epic-example'].editions.default.storeNamespace, 'namespace');
  assert.equal(state['custom-epic-example'].storeItemId, 'item');
  assert.equal(state['custom-ea-example'].store, 'ea');
  assert.equal(state['custom-ea-example'].custom, true);
  assert.equal((await context.addScannedLibraryGames([...candidates.keys()])).added.length, 0);
});

test('bulk import bounds disk work and preserves installs completed during validation', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const candidates = new Map(Array.from({ length: 250 }, (_, i) => {
    const slug = 'custom-steam-' + (i + 1);
    return [slug, { slug, title: slug, custom: true, dir: slug, exe: slug + '/game.exe' }];
  }));
  let pending = 0, peak = 0, writes = 0;
  let state = {};
  const context = {
    require, reviewedLibraryCandidates: candidates,
    fs: { promises: { async access() {
      peak = Math.max(peak, ++pending);
      await new Promise(resolve => setImmediate(resolve));
      pending--;
    } } },
    loadState: () => structuredClone(state), saveState: value => { state = value; writes++; },
    loadSettings: () => ({}), saveSettings() {}, exeOnDisk: record => record?.exe,
    ensureGameInstallRecord: () => ({ editions: {} }),
    syncGameInstallSummary: record => Object.assign(record, record.editions.default),
    scheduleQuietLibrarySyncRetry() {}, win: null,
  };
  vm.runInNewContext(source.slice(source.indexOf('function importRecordDigest('), source.indexOf('/**', source.indexOf('function addScannedLibraryGames('))), context);
  const progress = [];
  const result = context.addScannedLibraryGames([...candidates.keys()], (...args) => progress.push(args));
  state['custom-steam-1'] = { exe: 'different.exe' };
  assert.equal((await result).added.length, 249);
  assert.equal(state['custom-steam-1'].exe, 'different.exe');
  assert.equal(writes, 1);
  assert.deepEqual(progress[0], [16, 250]);
  assert.deepEqual(progress.at(-1), [250, 250]);
  assert.ok(peak > 0 && peak <= 16);
});
