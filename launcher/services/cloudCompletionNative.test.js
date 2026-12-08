const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const locations = require('./saveLocations');
const { createSaveData } = require('./SaveData');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-K.json');
const xdgWave = require('../../platform/scripts/catalog-waves/cloud-completion-L.requires-launcher.json');

test('new native recipes require known native executable context', () => {
  const fixes = Object.values(wave.operations[0].set)[0];
  assert.equal(locations.saveDirFor('fixture', { platform: 'linux', fixes }), null);
  assert.equal(locations.saveDirFor('fixture', { platform: 'linux', executable: '/game.exe', fixes }), null);
  assert.equal(locations.saveDirFor('fixture', { platform: 'linux', executable: '/game', fixes: { saves: { linux: { verified: 'fixture', path: { requires: 'unknown-capability', path: '%HOME%/saves' } } } } }), null);
});

test('Windows executables on Unix never resolve native save folders or legacy fallbacks', () => {
  for (const platform of ['linux', 'darwin']) {
    for (const fixes of [{ saves: { [platform]: { path: '%HOME%/native-saves', verified: 'fixture' } } }, {}]) {
      const ctx = { platform, executable: '/games/Game.EXE', fixes };
      assert.equal(locations.supportsCloudSaves('luanti', ctx), false);
      assert.equal(locations.saveDirFor('luanti', ctx), null);
    }
  }
  assert.equal(locations.supportsCloudSaves('fixture', { platform: 'win32', executable: 'game.exe', fixes: { saves: { win32: { path: '%HOME%/saves', verified: 'fixture' } } } }), true);
});

for (const operation of [...wave.operations, ...xdgWave.operations]) {
 for (const platform of Object.keys(Object.values(operation.set)[0].saves).filter(p => !Object.values(operation.expected)[0].saves[p])) {
  test(`${operation.key}/${platform} native progress round-trips without adjacent preferences`, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-native-saves-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const fixes = Object.values(operation.set)[0];
    const ctx = { platform, home: root, xdgDataHome: path.join(root, 'custom-data'), xdgConfigHome: path.join(root, 'custom-config'), exeDir: path.join(root, 'game'), executable: path.join(root, 'game', 'native'), fixes };
    const dir = locations.saveDirFor(operation.key, ctx);
    assert.ok(dir.startsWith(root));
    const relative = operation.key === 'meteorite' ? 'savegame.save' : operation.key.startsWith('morrowind') ? 'Character/slot.omwsave' : operation.key === 'necesse' ? 'worlds/World.zip' : operation.key === 'rimworld' ? 'Colony.rws' : operation.key === 'barotrauma' ? 'Multiplayer/campaign.save' : operation.key === 'stardew-valley' ? 'Farm_123/Farm_123' : 'Singleplayer_0/Level/Map/Objects.dat';
    const file = path.join(dir, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'original progress');
    const companion = operation.key === 'barotrauma' ? path.join(dir, 'Multiplayer', 'campaign_CharacterData.xml') : null;
    if (companion) fs.writeFileSync(companion, '<characters>original inventory</characters>');
    const preference = operation.key === 'necesse' ? path.join(dir, '..', 'settings.cfg') : path.join(dir, 'preferences.cfg');
    fs.writeFileSync(preference, 'keep');
    const filter = locations.policyFor(operation.key, ctx).filter;
    const store = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
    const snap = await store.snapshot('fixture', 'official', dir, { filter });
    assert.equal(snap.files, companion ? 2 : 1);
    fs.writeFileSync(file, 'changed');
    if (companion) fs.writeFileSync(companion, '<characters>changed</characters>');
    fs.writeFileSync(preference, 'new preference');
    await store.restore('fixture', 'official', dir, snap.id, { filter });
    assert.equal(fs.readFileSync(file, 'utf8'), 'original progress');
    if (companion) assert.equal(fs.readFileSync(companion, 'utf8'), '<characters>original inventory</characters>');
    assert.equal(fs.readFileSync(preference, 'utf8'), 'new preference');
    assert.equal(locations.saveDirFor(operation.key, { ...ctx, fixes: { saves: false } }), null);
    assert.equal(locations.saveDirFor(operation.key, { ...ctx, fixes: {} }), null);
  });
 }
}
