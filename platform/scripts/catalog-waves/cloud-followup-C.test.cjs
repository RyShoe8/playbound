const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const wave = require('./cloud-followup-C.json');
const steam = require('../../../launcher/services/steamAccountSaves');
const { createSaveData } = require('../../../launcher/services/SaveData');
const { createSaveOperations } = require('../../../launcher/services/saveOperations');
const fixes = wave.operations[0].set['launcherInstall.fixes'];
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-bombanana-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const client = path.join(root, 'Steam');
  fs.mkdirSync(path.join(client, 'config'), { recursive: true });
  fs.writeFileSync(path.join(client, 'steam.exe'), 'synthetic marker');
  const dir = id => path.join(client, 'userdata', String(id), '4656000', 'remote');
  // Illustrative binary bytes only: deliberately not a game-valid signature.
  const payload = id => Buffer.concat([Buffer.from('BNC1'), Buffer.from([1, 0, 0, 0]), Buffer.from(JSON.stringify({ SteamId: String(76561197960265728n + BigInt(id)), UnlockedIds: ['fixture'], Loadouts: [], BananaObfuscated: 'synthetic' })), Buffer.from([0, 255, 128])]);
  for (const id of [1, 2]) {
    fs.mkdirSync(dir(id), { recursive: true });
    fs.writeFileSync(path.join(dir(id), 'bn_customization.sav'), payload(id));
    fs.writeFileSync(path.join(dir(id), 'settings.json'), 'keep settings');
    fs.writeFileSync(path.join(dir(id), 'unknown.sav'), 'do not include');
  }
  const select = id => fs.writeFileSync(path.join(client, 'config', 'loginusers.vdf'), `"users" { "76561197960265729" { "MostRecent" "${id === 1 || id === 3 ? 1 : 0}" } "76561197960265730" { "MostRecent" "${id === 2 || id === 3 ? 1 : 0}" } }`);
  select(1);
  const context = { platform: 'win32', executable: path.join(root, 'BOMBANANA.exe'), fixes: structuredClone(fixes) };
  const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const controller = createSaveOperations({ saveData: sd, cloudSaves: {}, contextFor: () => context, loadSettings: () => ({}), saveSettings() {}, captureSteamAccount: opts => steam.captureSteamAccount({ ...opts, steamRoot: client }) });
  return { root, dir, payload, select, context, controller };
}
test('guarded wave changes only prior disabled save policy; platform limits and provenance explicit', () => {
  assert.equal(wave.operations.length, 1);
  const op = wave.operations[0];
  assert.equal(op.key, 'bombanana');
  assert.deepEqual(op.expected, { 'launcherInstall.fixes': { saves: false } });
  assert.deepEqual(Object.keys(op.set), ['launcherInstall.fixes']);
  assert.deepEqual(Object.keys(fixes), ['saves']);
  assert.deepEqual(fixes.saves.win32.path.files, ['bn_customization.sav']);
  assert.equal(fixes.saves.darwin, false); assert.equal(fixes.saves.linux, false);
  assert.ok(fixes.saves.win32.notice.length <= 300);
  assert.match(fixes.saves.win32.verified, /not gameplay tested/);
});
test('real SaveData restores opaque customization bytes only and preserves settings and foreign files', async t => {
  const f = fixture(t);
  const snap = await f.controller.snapshot('bombanana', 'official');
  assert.equal(snap.files, 1);
  assert.deepEqual(fs.readdirSync(snap.dir).sort(), ['.playbound-snapshot.json', 'bn_customization.sav']);
  assert.deepEqual(fs.readFileSync(path.join(snap.dir, 'bn_customization.sav')), f.payload(1));
  fs.writeFileSync(path.join(f.dir(1), 'bn_customization.sav'), 'changed');
  await f.controller.restore('bombanana', 'official', snap.id);
  assert.deepEqual(fs.readFileSync(path.join(f.dir(1), 'bn_customization.sav')), f.payload(1));
  assert.equal(fs.readFileSync(path.join(f.dir(1), 'settings.json'), 'utf8'), 'keep settings');
  assert.equal(fs.readFileSync(path.join(f.dir(1), 'unknown.sav'), 'utf8'), 'do not include');
  assert.deepEqual(fs.readFileSync(path.join(f.dir(2), 'bn_customization.sav')), f.payload(2));
});
test('account switch isolates snapshot namespaces and rejects restoring another account', async t => {
  const f = fixture(t); const a = await f.controller.snapshot('bombanana', 'official');
  f.select(2); const b = await f.controller.snapshot('bombanana', 'official');
  assert.notEqual(path.dirname(a.dir), path.dirname(b.dir));
  await assert.rejects(f.controller.restore('bombanana', 'official', a.id), /not found/);
  assert.deepEqual(fs.readFileSync(path.join(f.dir(2), 'bn_customization.sav')), f.payload(2));
});
test('ambiguous Steam identity fails closed', async t => {
  const f = fixture(t); f.select(3);
  await assert.rejects(f.controller.snapshot('bombanana', 'official'));
});
test('native macOS and Linux never resolve the Windows recipe', async t => {
  const f = fixture(t);
  for (const platform of ['darwin', 'linux']) {
    f.context.platform = platform; f.context.executable = path.join(f.root, 'BOMBANANA');
    await assert.rejects(f.controller.snapshot('bombanana', 'official'));
  }
});
