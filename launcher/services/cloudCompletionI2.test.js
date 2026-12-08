const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const locations = require('./saveLocations');
const { createSaveData } = require('./SaveData');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-I2.json');
const previous = require('../../platform/scripts/catalog-waves/cloud-completion-I.json');

test('I2 changes only saves and guards Shadow Warrior against I.set exactly', () => {
  assert.equal(wave.operations.length, 2);
  for (const op of wave.operations) {
    const strip = value => { const copy = structuredClone(value || {}); delete copy.saves; return copy; };
    assert.deepEqual(strip(op.expected['launcherInstall.fixes']), strip(op.set['launcherInstall.fixes']));
    assert.match(op.set['launcherInstall.fixes'].saves.win32.verified, /not gameplay tested/);
  }
  assert.deepEqual(wave.operations[0].expected, previous.operations.find(op => op.key === wave.operations[0].key).set);
  assert.equal(wave.operations[1].set['launcherInstall.fixes'].saves.win32.path.directory.steamAccount.appId, '632360');
});

test('exact ancestor dot selects marked root and restores root/dragon slots only', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-i2-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game');
  for (const name of ['DOSBOX', 'dragon']) fs.mkdirSync(path.join(game, name), { recursive: true });
  for (const [name, data] of Object.entries({ 'dosbox_swarrior_single.conf': 'marker', 'game0.sav': 'base', 'dragon/game1.sav': 'dragon', 'SW.CFG': 'preferences', 'other.sav': 'other' })) fs.writeFileSync(path.join(game, name), data);
  const op = wave.operations[0];
  const context = { platform: 'win32', exeDir: path.join(game, 'DOSBOX'), fixes: op.set['launcherInstall.fixes'] };
  assert.equal(locations.saveDirFor(op.key, context), game);
  const policy = locations.policyFor(op.key, context);
  const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const snap = await sd.snapshot(op.key, 'official', game, { filter: policy.filter });
  assert.equal(snap.files, 2);
  fs.writeFileSync(path.join(game, 'game0.sav'), 'changed');
  fs.writeFileSync(path.join(game, 'dragon/game1.sav'), 'changed');
  fs.writeFileSync(path.join(game, 'SW.CFG'), 'new preferences');
  await sd.restore(op.key, 'official', game, snap.id, { filter: policy.filter });
  assert.equal(fs.readFileSync(path.join(game, 'game0.sav'), 'utf8'), 'base');
  assert.equal(fs.readFileSync(path.join(game, 'dragon/game1.sav'), 'utf8'), 'dragon');
  assert.equal(fs.readFileSync(path.join(game, 'SW.CFG'), 'utf8'), 'new preferences');
  assert.equal(fs.readFileSync(path.join(game, 'other.sav'), 'utf8'), 'other');
  for (const child of ['./', './dragon', 'dragon/.', '..', '../dragon', 'dragon/../dragon']) {
    const bad = structuredClone(context); bad.fixes.saves.win32.path.directory.child = child;
    assert.equal(locations.saveDirFor(op.key, bad), null, child);
  }
  fs.unlinkSync(path.join(game, 'dosbox_swarrior_single.conf'));
  assert.equal(locations.saveDirFor(op.key, context), null);
});
