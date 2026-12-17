const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const steam = require('./steamAccountSaves');
const locations = require('./saveLocations');
const { createSaveData } = require('./SaveData');
const { createSaveOperations } = require('./saveOperations');
const descriptor = { appId: '4398020', location: { root: 'local-low', path: 'High Mountain Games/Blastlane Racers/Users' } };
const id = n => String(76561197960265728n + BigInt(n));
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-external-steam-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const client = path.join(root, 'steam');
  fs.mkdirSync(path.join(client, 'config'), { recursive: true });
  fs.writeFileSync(path.join(client, 'steam.exe'), 'marker');
  const home = path.join(root, 'home');
  const dir = n => path.join(home, 'AppData', 'LocalLow', ...descriptor.location.path.split('/'), id(n));
  for (const n of [1, 2]) {
    fs.mkdirSync(path.join(client, 'userdata', String(n)), { recursive: true });
    fs.mkdirSync(dir(n), { recursive: true });
    fs.writeFileSync(path.join(dir(n), 'car_progress.json'), JSON.stringify({ unlocks: n }));
    fs.writeFileSync(path.join(dir(n), 'settings.json'), 'leave settings');
  }
  const select = n => fs.writeFileSync(path.join(client, 'config', 'loginusers.vdf'),
    `"users" { "${id(1)}" { "MostRecent" "${n === 1 ? 1 : 0}" } "${id(2)}" { "MostRecent" "${n === 2 ? 1 : 0}" } }`);
  select(1);
  const capture = () => steam.captureSteamAccount({ platform: 'win32', steamRoot: client });
  const filter = { directory: { requires: 'steam-account-root', path: descriptor }, files: ['car_progress.json'] };
  const context = { home, platform: 'win32', executable: path.join(root, 'game.exe'),
    fixes: { saves: { win32: { path: filter, verified: 'Synthetic transport test' } } } };
  const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const ops = createSaveOperations({ saveData: sd, cloudSaves: {}, contextFor: () => context,
    loadSettings: () => ({}), saveSettings: () => {}, captureSteamAccount: capture });
  return { root, home, dir, select, capture, context, filter, sd, ops };
}
test('external Steam folder resolves exactly one captured SteamID64, including a new destination', t => {
  const f = fixture(t); const binding = f.capture();
  const resolved = steam.resolveSteamAccountSave(binding, descriptor, f.context);
  assert.equal(resolved.directory, f.dir(1));
  assert.deepEqual(resolved.owner, { provider: 'steam', accountId: '1', appId: '4398020' });
  assert.equal(locations.saveDirFor('synthetic', { ...f.context, steamAccountBinding: binding }), f.dir(1));
  fs.rmSync(f.dir(1), { recursive: true });
  assert.equal(steam.resolveSteamAccountSave(binding, descriptor, f.context).directory, f.dir(1));
  assert.equal(fs.existsSync(f.dir(1)), false);
  f.select(2);
  assert.equal(steam.resolveSteamAccountSave(binding, descriptor, f.context), null);
});
test('external root rejects unsupported selectors and path escapes', t => {
  const f = fixture(t); const binding = f.capture();
  for (const bad of ['../Other', '/absolute', 'Users/*', 'Users\\Other', 'Users/./Other', 'Users/%HOME%', 'Users/Other:stream', 'Users/']) {
    assert.equal(steam.resolveSteamAccountSave(binding, { ...descriptor, location: { root: 'local-low', path: bad } }, f.context), null);
  }
  for (const bad of [{ ...descriptor, child: 'remote' }, { ...descriptor, location: { ...descriptor.location, root: 'arbitrary' } }])
    assert.equal(steam.resolveSteamAccountSave(binding, bad, f.context), null);
  assert.equal(steam.resolveSteamAccountSave(binding, descriptor, { ...f.context, platform: 'linux' }), null);
  assert.equal(locations.saveDirFor('synthetic', { ...f.context, executable: null, steamAccountBinding: binding }), null);
  assert.throws(() => steam.assertSaveOwnership(f.filter, null), /owner binding/);
});
test('symlinked external account root is rejected', t => {
  const f = fixture(t); const binding = f.capture();
  fs.rmSync(f.dir(1), { recursive: true });
  fs.symlinkSync(f.dir(2), f.dir(1), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(steam.resolveSteamAccountSave(binding, descriptor, f.context), null);
});
test('manual snapshots restore only selected owner and payload; account switch cannot restore another user', async t => {
  const f = fixture(t); const a = await f.ops.snapshot('synthetic');
  assert.equal(a.files, 1);
  fs.writeFileSync(path.join(f.dir(1), 'car_progress.json'), 'changed');
  await f.ops.restore('synthetic', 'official', a.id);
  assert.equal(fs.readFileSync(path.join(f.dir(1), 'car_progress.json'), 'utf8'), '{"unlocks":1}');
  assert.equal(fs.readFileSync(path.join(f.dir(1), 'settings.json'), 'utf8'), 'leave settings');
  assert.equal(fs.readFileSync(path.join(f.dir(2), 'car_progress.json'), 'utf8'), '{"unlocks":2}');
  f.select(2);
  await assert.rejects(f.ops.restore('synthetic', 'official', a.id), /not found/);
});

// Exercise the exact production selectors with a fake client and two users.
const rules = require('../../platform/src/lib/data/steamSaveDefaults.json');
for (const [slug, examples, excluded] of [
  ['palworld', ['World/Level.sav','World/LevelMeta.sav','World/Players/1.sav','World/WorldOption.sav','World/LocalData.sav'], 'World/backup/world/old/Level.sav'],
  ['satisfactory', ['Factory.sav','Factory_autosave_0.sav'], 'preferences.ini'],
  ['enshrouded', ['character0.ksd','character15.ksd','world9.ksd'], 'global.ksd'],
]) {
  test(slug + ' snapshot and restore stay within the selected Steam account', async t => {
    const f = fixture(t);
    const localAppData = path.join(f.home, 'custom-local');
    const { win32: directory, files } = rules[slug];
    const rule = directory.path || directory.steamAccount;
    const expected = n => rule.location
      ? path.join(localAppData, ...rule.location.path.split('/'), id(n))
      : path.join(f.root, 'steam', 'userdata', String(n), rule.appId, rule.child);
    f.context.localAppData = localAppData;
    f.context.fixes.saves.win32.path = { directory, files };
    const binding = f.capture();
    const ctx = { ...f.context, steamAccountBinding: binding };
    assert.equal(locations.saveDirFor(slug, ctx), expected(1));
    if (rule.location) {
      assert.equal(steam.resolveSteamAccountSave(binding, { ...rule, appId: '123' }, ctx), null);
      assert.equal(steam.resolveSteamAccountSave(binding, rule, { ...ctx, localAppData: 'relative' }), null);
    }
    const write = (n, name, value) => {
      const target = path.join(expected(n), name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, value);
    };
    for (const name of [...examples, excluded]) {
      write(1, name, 'initial');
      write(2, name, 'other');
    }
    const snap = await f.ops.snapshot(slug);
    assert.equal(snap.files, examples.length);
    for (const name of [...examples, excluded]) write(1, name, 'updated');
    await f.ops.restore(slug, 'official', snap.id);
    for (const name of [...examples, excluded]) {
      assert.equal(fs.readFileSync(path.join(expected(1), name), 'utf8'), name === excluded ? 'updated' : 'initial');
    }
    f.select(2);
    assert.equal(locations.saveDirFor(slug, ctx), null);
    await assert.rejects(f.ops.restore(slug, 'official', snap.id), /not found/);
    for (const name of [...examples, excluded]) {
      assert.equal(fs.readFileSync(path.join(expected(2), name), 'utf8'), 'other');
    }
  });
}
