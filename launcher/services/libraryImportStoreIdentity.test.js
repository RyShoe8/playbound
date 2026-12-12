const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('reviewed imports retain store launch and controller identity in undoable editions', () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const candidates = new Map([
    ['custom-epic-example', { slug: 'custom-epic-example', title: 'Epic example', custom: true, store: 'epic', storeId: 'App', storeNamespace: 'namespace', storeItemId: 'item', exe: 'game.exe', dir: 'game' }],
    ['custom-ea-example', { slug: 'custom-ea-example', title: 'EA example', custom: true, store: 'ea', storeId: 'offer', exe: 'ea.exe', dir: 'ea' }],
  ]);
  let state = {};
  let settings = {};
  const context = { require, fs: { existsSync: () => true }, reviewedLibraryCandidates: candidates,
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
  const result = context.addScannedLibraryGames([...candidates.keys(), 'custom-epic-example']);
  assert.equal(result.added.length, 2);
  assert.equal(settings.lastLibraryImport.length, 2);
  assert.equal(state['custom-epic-example'].editions.default.storeNamespace, 'namespace');
  assert.equal(state['custom-epic-example'].storeItemId, 'item');
  assert.equal(state['custom-ea-example'].store, 'ea');
  assert.equal(state['custom-ea-example'].custom, true);
  assert.equal(context.addScannedLibraryGames([...candidates.keys()]).added.length, 0);
});
