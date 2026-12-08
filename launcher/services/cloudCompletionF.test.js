const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSaveData } = require('./SaveData');
const locations = require('./saveLocations');
const { selectedFiles } = require('./filteredSaves');
const { mergeFixes } = require('./launchFixes/catalogFixes');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-F.json');
const research = require('../../platform/scripts/catalog-waves/cloud-completion-F.research.json');
const fixesFor = op => op.kind === 'game' ? op.set['launcherInstall.fixes'] : (op.set['installConfig.playbound_installer.fixes'] ?? op.set.installConfig.playbound_installer.fixes);

// Reusable filesystem validation for every recipe fixture in this wave.
for (const fixture of research.syntheticFixtures) {
  test(`${fixture.key}: filtered restore, exclusions, undo and platform boundaries`, async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-wave-f-'));
    t.after(async () => {
      assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
      await fs.rm(root, { recursive: true, force: true });
    });
    const op = wave.operations.find(op => op.key === fixture.key);
    const fixes = fixesFor(op);
    const exeDir = path.join(root, 'game');
    await fs.mkdir(exeDir);
    const ctx = { platform: 'win32', exeDir, installDir: exeDir, home: path.join(root, 'home'), localAppData: path.join(root, 'local'), fixes };
    if (fixture.marker) {
      assert.equal(locations.saveDirFor(fixture.key, ctx), null);
      await fs.writeFile(path.join(exeDir, fixture.marker), 'synthetic executable marker');
    }
    const dir = locations.saveDirFor(fixture.key, ctx);
    assert.ok(dir && dir.startsWith(root));
    const filter = locations.policyFor(fixture.key, ctx).filter;
    for (const name of [...fixture.positive, ...fixture.negative]) {
      await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
      await fs.writeFile(path.join(dir, name), fixture.positive.includes(name) ? 'old progression' : 'private excluded fixture');
    }
    // Sibling configuration must remain untouched even for an entire save-only directory.
    const sibling = path.join(path.dirname(dir), 'unrelated-settings.cfg');
    await fs.writeFile(sibling, 'player preferences');
    assert.deepEqual((await selectedFiles(dir, filter)).sort(), [...fixture.positive].sort());
    const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
    const [game, edition = 'official'] = fixture.key.split('/');
    const snap = await sd.snapshot(game, edition, dir, { filter });
    assert.equal(snap.status, 'captured');
    assert.equal(snap.files, fixture.positive.length);
    for (const name of fixture.positive) await fs.writeFile(path.join(dir, name), 'new progression');
    const result = await sd.restore(game, edition, dir, snap.id, { filter });
    for (const name of fixture.positive) assert.equal(await fs.readFile(path.join(dir, name), 'utf8'), 'old progression');
    for (const name of fixture.negative) assert.equal(await fs.readFile(path.join(dir, name), 'utf8'), 'private excluded fixture');
    assert.equal(await fs.readFile(sibling, 'utf8'), 'player preferences');
    await sd.restore(game, edition, dir, result.safetySnapshot, { filter });
    for (const name of fixture.positive) assert.equal(await fs.readFile(path.join(dir, name), 'utf8'), 'new progression');
    for (const platform of ['darwin', 'linux']) assert.equal(locations.saveDirFor(game, { ...ctx, platform }), null);
    assert.equal(locations.saveDirFor(game, { ...ctx, fixes: mergeFixes(fixes, { saves: false }) }), null);
  });
}

test('wave changes only save policy and preserves every unrelated current fix/config', () => {
  for (const op of wave.operations) {
    const field = op.kind === 'game' ? 'launcherInstall.fixes' : Object.hasOwn(op.set, 'installConfig.playbound_installer.fixes') ? 'installConfig.playbound_installer.fixes' : 'installConfig';
    const expected = structuredClone(op.expected[field] || {});
    const actual = structuredClone(op.set[field]);
    if (field !== 'installConfig') {
      delete expected.saves; delete actual.saves;
    } else {
      delete actual.playbound_installer.fixes.saves;
      if (!Object.keys(actual.playbound_installer.fixes).length) delete actual.playbound_installer.fixes;
      if (!Object.keys(actual.playbound_installer).length) delete actual.playbound_installer;
    }
    assert.deepEqual(actual, expected);
  }
});

test('editions do not inherit another engine or base statistics payload', () => {
  const base = fixesFor(wave.operations.find(op => op.key === 'alien-swarm'));
  for (const slug of ['alien-swarm-reactive-drop', 'lambda-wars']) {
    const own = fixesFor(wave.operations.find(op => op.key === `alien-swarm/${slug}`));
    assert.deepEqual(mergeFixes(base, own).saves, own.saves);
    assert.notDeepEqual(own.saves, base.saves);
  }
  const among = fixesFor(wave.operations.find(op => op.key === 'among-us'));
  const tou = fixesFor(wave.operations.find(op => op.key === 'among-us/town-of-us-mira'));
  assert.equal(mergeFixes(among, tou).saves, false);
});
