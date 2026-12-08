const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createSaveData } = require('./SaveData');
const { createSaveOperations } = require('./saveOperations');

test('native save mutation boundaries reject managed launches while async probes are in flight', () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const start = source.indexOf('function assertNativeSaveClosed(slug, runtime)');
  const end = source.indexOf('const saveOperations =', start);
  const runtime = { activeLaunches: new Map(), path };
  const vm = require('node:vm'); vm.createContext(runtime); vm.runInContext(source.slice(start, end), runtime);
  runtime.assertNativeSaveClosed('game', { executable: '/game/julius.exe' }, true);
  runtime.activeLaunches.set('game', {});
  assert.throws(() => runtime.assertNativeSaveClosed('game', { executable: '/game/julius.exe' }, false), /Close the game/);
  assert.throws(() => runtime.assertNativeSaveClosed('game', null, false), /Close the game/);
});
test('main process supplies actual launch CWD and current manual arguments to Julius', () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const start = source.indexOf('function saveContextFor(slug, editionSlug, launchInputs)');
  const end = source.indexOf('function assertLuantiWorldsClosed', start);
  assert.ok(start > 0 && end > start);
  const runtime = {
    catalogEntry: () => ({}),
    buildSaveContext: (_slug, _edition, { launchInputs }) => ({ executable: '/bin/julius', launchArgs: launchInputs?.args || ['current-assets'] }),
    saveLocations: { nativeSaveRuleFor: () => ({}), effectiveRetroArchRuleFor: () => null },
    GameLauncher: { resolveWorkingDirectory: () => '/manual-cwd' },
    app: { getPath: name => '/user/' + name }, process: { platform: 'linux', env: { XDG_DATA_HOME: '/xdg' } },
  };
  const vm = require('node:vm'); vm.createContext(runtime); vm.runInContext(source.slice(start, end), runtime);
  const manual = runtime.saveContextFor('game', 'julius').nativeSaveLaunch;
  assert.equal(manual.cwd, '/manual-cwd'); assert.equal(manual.args[0], 'current-assets');
  const launch = runtime.saveContextFor('game', 'julius', { args: ['actual-assets'], cwd: '/actual-cwd' }).nativeSaveLaunch;
  assert.equal(launch.cwd, '/actual-cwd'); assert.equal(launch.args[0], 'actual-assets');
  assert.equal(launch.xdgDataHome, '/xdg'); assert.equal(launch.appData, '/user/appData');
});
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-julius-integration-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const executable = path.join(root, 'julius.exe'); fs.writeFileSync(executable, 'synthetic');
  fs.writeFileSync(path.join(root, 'c3.eng'), Buffer.alloc(8028));
  fs.writeFileSync(path.join(root, 'c3_mm.eng'), Buffer.alloc(32024));
  fs.writeFileSync(path.join(root, 'mission.sav'), 'campaign');
  fs.writeFileSync(path.join(root, 'julius.ini'), 'local settings');
  const rule = { version: '1.8.0', platform: 'win32', executableSha256: crypto.createHash('sha256').update('synthetic').digest('hex') };
  const context = { platform: 'win32', executable,
    nativeSaveLaunch: { platform: 'win32', executable, cwd: root, args: [], home: root, appData: root },
    fixes: { saves: { win32: { verified: 'Synthetic test', path: { directory: { requires: 'julius-root', path: rule }, files: ['*.sav'] } } } } };
  let running = false;
  const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const ops = createSaveOperations({ saveData: sd, cloudSaves: {}, contextFor: () => context,
    loadSettings: () => ({}), saveSettings: () => {}, assertNativeSaveClosed: () => { if (running) throw Error('running'); } });
  return { root, context, ops, running: value => { running = value; } };
}
test('Julius lifecycle captures a selected root and restores only .sav progress', async t => {
  const f = fixture(t);
  await assert.rejects(f.ops.afterPlay('caesar-3', 'julius'), /not captured/);
  await f.ops.captureLaunch('caesar-3', 'julius');
  const result = await f.ops.afterPlay('caesar-3', 'julius');
  assert.equal(result.status, 'captured');
  fs.writeFileSync(path.join(f.root, 'mission.sav'), 'changed');
  await f.ops.restore('caesar-3', 'julius', result.id);
  assert.equal(fs.readFileSync(path.join(f.root, 'mission.sav'), 'utf8'), 'campaign');
  assert.equal(fs.readFileSync(path.join(f.root, 'julius.ini'), 'utf8'), 'local settings');
});
test('Julius rejects running games, changed launch roots and removed catalog recipes', async t => {
  const f = fixture(t);
  f.running(true); await assert.rejects(f.ops.snapshot('caesar-3', 'julius'), /running/);
  f.running(false); await f.ops.captureLaunch('caesar-3', 'julius');
  f.context.nativeSaveLaunch.args = ['--unknown'];
  await assert.rejects(f.ops.afterPlay('caesar-3', 'julius'), { code: 'SAVE_ROOT_CHANGED' });
  f.context.nativeSaveLaunch.args = []; await f.ops.captureLaunch('caesar-3', 'julius');
  f.context.fixes.saves = false;
  assert.equal((await f.ops.afterPlay('caesar-3', 'julius')).status, 'unsupported');
});
test('Julius does not recapture a different valid asset root after play', async t => {
  const f = fixture(t);
  await f.ops.captureLaunch('caesar-3', 'julius');
  const other = path.join(f.root, 'other'); fs.mkdirSync(other);
  fs.copyFileSync(path.join(f.root, 'c3.eng'), path.join(other, 'c3.eng'));
  fs.copyFileSync(path.join(f.root, 'c3_mm.eng'), path.join(other, 'c3_mm.eng'));
  fs.writeFileSync(path.join(other, 'other.sav'), 'different campaign');
  f.context.nativeSaveLaunch.args = [other];
  await assert.rejects(f.ops.afterPlay('caesar-3', 'julius'), { code: 'SAVE_ROOT_CHANGED' });
});
