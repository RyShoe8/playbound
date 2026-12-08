const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const locations = require('./saveLocations');
const { createSaveData } = require('./SaveData');
const { selectedFiles } = require('./filteredSaves');
const { mergeFixes } = require('./launchFixes/catalogFixes');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-F5-editions.json');
const research = require('../../platform/scripts/catalog-waves/cloud-completion-F5-editions.research.json');
const publicData = require('../../platform/scripts/catalog-waves/cloud-completion-F5-editions.public.json');
const fixesFor = op => op.kind === 'game' ? op.set['launcherInstall.fixes'] : op.set['installConfig.playbound_installer.fixes'];

for (const fixture of research.syntheticFixtures) test(`${fixture.key}/${fixture.platform}: scoped progress roundtrip excludes unrelated files`, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-f5-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    await fs.rm(root, { recursive: true, force: true });
  });
  const op = wave.operations.find(op => op.key === fixture.key), fixes = fixesFor(op);
  const exeDir = path.join(root, 'game');
  await fs.mkdir(exeDir);
  const ctx = { platform: fixture.platform, fixes, exeDir, installDir: exeDir,
    executable: path.join(exeDir, fixture.platform === 'win32' ? 'game.exe' : 'native'),
    home: path.join(root, 'home'), documents: path.join(root, 'documents'), appData: path.join(root, 'appdata') };
  const dir = locations.saveDirFor(fixture.key.split('/')[0], ctx);
  assert.ok(dir && dir.startsWith(root));
  const filter = locations.policyFor(fixture.key.split('/')[0], ctx).filter;
  for (const name of [...fixture.positive, ...fixture.negative]) {
    const file = path.join(dir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, fixture.positive.includes(name) ? 'old campaign' : 'excluded preferences/auth/other game');
  }
  assert.deepEqual((await selectedFiles(dir, filter)).sort(), [...fixture.positive].sort());
  const sd = createSaveData({ snapshotRoot: path.join(root, 'history') });
  const [game, edition = 'official'] = fixture.key.split('/');
  const snap = await sd.snapshot(game, edition, dir, { filter });
  assert.equal(snap.files, fixture.positive.length);
  for (const name of fixture.positive) await fs.writeFile(path.join(dir, name), 'new campaign');
  await sd.restore(game, edition, dir, snap.id, { filter });
  for (const name of fixture.positive) assert.equal(await fs.readFile(path.join(dir, name), 'utf8'), 'old campaign');
  for (const name of fixture.negative) assert.equal(await fs.readFile(path.join(dir, name), 'utf8'), 'excluded preferences/auth/other game');
  if (fixture.platform !== 'win32') {
    assert.equal(locations.saveDirFor(game, { ...ctx, executable: path.join(exeDir, 'game.exe') }), null);
    assert.equal(locations.saveDirFor(game, { ...ctx, executable: undefined }), null);
  }
});

test('OpenRA selects support ROOT precedence even before its Saves child exists', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-f5-root-'));
  t.after(async () => { assert.equal(path.dirname(root), os.tmpdir()); await fs.rm(root, { recursive: true, force: true }); });
  const ctx = { platform: 'win32', fixes: fixesFor(wave.operations.find(op => op.key === 'openra/combined-arms')),
    exeDir: path.join(root, 'game'), appData: path.join(root, 'appdata'), documents: path.join(root, 'documents') };
  const legacy = path.join(ctx.documents, 'OpenRA'), modern = path.join(ctx.appData, 'OpenRA'), portable = path.join(ctx.exeDir, 'Support');
  await fs.mkdir(path.join(legacy, 'Saves'), { recursive: true });
  assert.equal(locations.saveDirFor('openra', ctx), path.join(legacy, 'Saves'));
  await fs.mkdir(modern, { recursive: true });
  assert.equal(locations.saveDirFor('openra', ctx), path.join(modern, 'Saves'));
  await fs.mkdir(portable, { recursive: true });
  assert.equal(locations.saveDirFor('openra', ctx), path.join(portable, 'Saves'));
});

test('F5 guards match public records, change only saves, and prevent unsafe edition inheritance', () => {
  for (const op of wave.operations) {
    const [game, edition] = op.key.split('/');
    const field = op.kind === 'game' ? 'launcherInstall.fixes' : 'installConfig.playbound_installer.fixes';
    const originalConfig = edition ? publicData[game].editions.data.editions.find(e => e.slug === edition).installConfig : null;
    const expected = op.kind === 'game' ? publicData[game].install.data.fixes :
      originalConfig.playbound_installer?.fixes ?? null;
    assert.deepEqual(Object.keys(op.expected), [field]);
    assert.deepEqual(Object.keys(op.set), [field]);
    assert.deepEqual(op.expected[field], expected);
    const before = structuredClone(expected || {}), after = structuredClone(op.set[field]);
    delete before.saves; delete after.saves;
    assert.deepEqual(after, before, 'preserve all unrelated fixes');
    if (edition) {
      // Simulate the dotted update against raw config with a different version
      // shape than the enriched public response. Neither generated versionLabel
      // nor current unrelated config belongs in this guard or write.
      const rawConfig = structuredClone(originalConfig);
      delete rawConfig.playbound_installer.versionLabel;
      rawConfig.playbound_installer.detectedVersion = 'newer-raw-version';
      rawConfig.unrelated = { preserve: 'concurrent catalog field' };
      const updated = structuredClone(rawConfig);
      updated.playbound_installer.fixes = structuredClone(op.set[field]);
      delete updated.playbound_installer.fixes;
      const unrelatedBefore = structuredClone(rawConfig);
      delete unrelatedBefore.playbound_installer.fixes;
      assert.deepEqual(updated, unrelatedBefore);
      assert.equal(Object.hasOwn(updated.playbound_installer, 'versionLabel'), false);
    }
    if (edition) {
      const merged = mergeFixes(publicData[game].install.data.fixes || {}, fixesFor(op));
      assert.deepEqual(merged.saves, fixesFor(op).saves);
    }
  }
  assert.equal(fixesFor(wave.operations.find(op => op.key === 'openttd/jgrpp')).saves, false);
  assert.equal(wave.operations.some(op => op.key.includes('risk-of-rain')), false, 'I2 owns that operation');
  assert.equal(research.games.length, 8);
});
