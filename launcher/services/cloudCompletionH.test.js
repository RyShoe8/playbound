const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const locations = require('./saveLocations');
const { createSaveData } = require('./SaveData');
const { mergeFixes } = require('./launchFixes/catalogFixes');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-H.json');
const evidence = require('../../platform/scripts/catalog-waves/cloud-completion-H.research.json');
const operation = key => wave.operations.find(o => o.key === key);
const fixes = operation('outrun').set['launcherInstall.fixes'];

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-cloud-h-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const exeDir = path.join(root, 'native');
  fs.mkdirSync(exeDir);
  return { root, exeDir, ctx: { platform: 'linux', exeDir, installDir: root, fixes } };
}
function write(root, relative, contents) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

test('H native score recipe requires actual executable marker and fails closed on other platforms', t => {
  const { exeDir, ctx } = fixture(t);
  assert.equal(locations.saveDirFor('outrun', ctx), null);
  write(exeDir, 'OutRun.exe', 'Windows executable is not the native marker');
  assert.equal(locations.saveDirFor('outrun', ctx), null);
  write(exeDir, 'OutRun', 'native marker');
  assert.equal(locations.saveDirFor('outrun', ctx), path.join(exeDir, 'Resources', 'Score'));
  assert.equal(fs.existsSync(path.join(exeDir, 'Resources')), false);
  assert.equal(locations.saveDirFor('outrun', { ...ctx, platform: 'darwin' }), null);
  assert.equal(locations.saveDirFor('outrun', { ...ctx, platform: 'win32' }), path.join(exeDir, 'Resources', 'Score'));
  assert.equal(locations.saveDirFor('outrun', { ...ctx, exeDir: undefined }), null);
  assert.equal(locations.saveDirFor('outrun', { ...ctx, fixes: mergeFixes(fixes, { saves: false }) }), null);
});

test('H native scores round-trip all 27 exact files while preserving settings and credentials', async t => {
  const { root, exeDir, ctx } = fixture(t);
  write(exeDir, 'OutRun', 'marker');
  const dir = locations.saveDirFor('outrun', ctx);
  const policy = locations.policyFor('outrun', ctx);
  const included = fixes.saves.linux.path.files;
  assert.equal(included.length, 27);
  for (const f of included) write(dir, f, 'old progress ' + f);
  const excluded = ['OriginalMode/scoresOtherLow.txt', 'OriginalMode/settings.txt',
    'OriginalMode/nested/scoresEasyLow.txt', 'credentials.json', 'debug.log'];
  for (const f of excluded) write(dir, f, 'old unrelated');
  write(exeDir, 'Resources/Settings/Settings.txt', 'old controls');
  const saves = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const options = { filter: policy.filter, only: policy.only };
  const snap = await saves.snapshot('outrun', 'official', dir, options);
  assert.equal(snap.files, 27);
  for (const f of included) write(dir, f, 'new progress');
  for (const f of excluded) write(dir, f, 'new unrelated');
  write(exeDir, 'Resources/Settings/Settings.txt', 'new controls');
  await saves.restore('outrun', 'official', dir, snap.id, options);
  for (const f of included) assert.equal(fs.readFileSync(path.join(dir, f), 'utf8'), 'old progress ' + f);
  for (const f of excluded) assert.equal(fs.readFileSync(path.join(dir, f), 'utf8'), 'new unrelated');
  assert.equal(fs.readFileSync(path.join(exeDir, 'Resources/Settings/Settings.txt'), 'utf8'), 'new controls');
});

test('H rejects linked score directories', t => {
  const { root, exeDir, ctx } = fixture(t);
  write(exeDir, 'OutRun', 'marker');
  const target = path.join(root, 'elsewhere');
  fs.mkdirSync(target);
  fs.mkdirSync(path.join(exeDir, 'Resources'));
  fs.symlinkSync(target, path.join(exeDir, 'Resources', 'Score'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(locations.saveDirFor('outrun', ctx), null);
});

test('H provider exclusions and OmegA override cannot inherit an unrelated engine profile', () => {
  for (const row of evidence.outcomes.filter(r => r.status === 'provider-managed')) {
    const effective = operation(row.slug).set['launcherInstall.fixes'];
    for (const platform of ['win32', 'darwin', 'linux']) {
      assert.equal(locations.saveDirFor(row.slug, { platform, fixes: effective }), null);
    }
  }
  const omega = operation('openarena/omega').set.installConfig.playbound_installer.fixes;
  const parent = { saves: { win32: { path: 'C:/unrelated/openarena', verified: 'fixture' } } };
  assert.equal(locations.saveDirFor('openarena', { platform: 'win32', fixes: mergeFixes(parent, omega) }), null);
});

test('H wave guards public values, preserves unrelated fields and accounts for every assigned game', () => {
  assert.equal(evidence.outcomes.length, 13);
  assert.equal(new Set(evidence.outcomes.map(r => r.slug)).size, 13);
  for (const op of wave.operations) {
    assert.deepEqual(Object.keys(op.expected), Object.keys(op.set));
    const snapshot = evidence.publicSnapshots.find(s => s.slug === op.key.split('/')[0]);
    if (op.kind === 'game') {
      assert.deepEqual(op.expected['launcherInstall.fixes'], snapshot.install.data.fixes);
      const { saves, ...rest } = op.set['launcherInstall.fixes'];
      const { saves: oldSaves, ...oldRest } = op.expected['launcherInstall.fixes'] || {};
      assert.deepEqual(rest, oldRest);
    } else {
      const edition = snapshot.editions.data.find(e => e.slug === 'omega');
      assert.equal(edition.virtual, false);
      assert.deepEqual(op.expected.installConfig, edition.installConfig);
      const newConfig = structuredClone(op.set.installConfig);
      delete newConfig.playbound_installer.fixes;
      assert.deepEqual(newConfig, edition.installConfig);
    }
  }
  for (const row of evidence.outcomes.filter(r => r.status === 'blocked')) {
    assert.ok(row.blocker && row.sources.length);
    assert.equal(operation(row.slug), undefined, 'blocked parents remain unchanged');
  }
  assert.match(fixes.saves.linux.verified, /not gameplay tested/);
});

// Transport fixtures deliberately are not represented as gameplay-generated saves.
// Exercise each actual wave recipe with its real resolver and file policy.
const cases = [
  { slug: 'outrun', platform: 'win32', marker: 'Outrun.exe',
    included: fixes.saves.win32.path.files,
    excluded: ['OriginalMode/scoresEasyLow.txt', 'scoresSecretLow.txt', 'Settings.txt'] },
  ...['win32', 'darwin', 'linux'].map(platform => ({ slug: 'hurry-curry', platform,
    included: ['profile'], excluded: ['settings.json', 'scoreboards.json', 'credentials.json', 'profile.bak'] })),
  { slug: 'hydorah', platform: 'win32', included: ['savegame', 'key_config.ini'],
    excluded: ['Hydorah.exe', 'readme.txt', 'music/song.mp3', 'credentials.json', 'savegame.bak'] },
  { slug: 'medal-of-honor-retro-remake', platform: 'win32',
    included: ['Stats.sav', 'MSN1LVL1.sav', 'MSN9LVL4.sav'],
    excluded: ['Settings.sav', 'credentials.sav', 'Config/GameUserSettings.ini', 'nested/MSN1LVL1.sav', 'Other.sav'] },
];

for (const item of cases) test(`H ${item.slug} ${item.platform} exact payload round-trip`, async t => {
  const { root, exeDir } = fixture(t);
  if (item.marker) write(exeDir, item.marker, 'shipped marker');
  const currentFixes = operation(item.slug).set['launcherInstall.fixes'];
  const ctx = { platform: item.platform, exeDir, installDir: root,
    home: path.join(root, 'home'), appData: path.join(root, 'roaming'),
    localAppData: path.join(root, 'local'), xdgDataHome: path.join(root, 'custom-data'), fixes: currentFixes };
  const dir = locations.saveDirFor(item.slug, ctx);
  assert.ok(dir && path.isAbsolute(dir));
  if (item.slug === 'hurry-curry') {
    const expected = item.platform === 'win32' ? path.join(ctx.appData, 'hurrycurry')
      : item.platform === 'darwin' ? path.join(ctx.home, 'Library', 'Application Support', 'hurrycurry')
      : path.join(ctx.xdgDataHome, 'hurrycurry');
    assert.equal(dir, expected);
    if (item.platform === 'linux') {
      // An existing default root must never defeat an explicit XDG_DATA_HOME.
      write(ctx.home, '.local/share/hurrycurry/profile', 'stale default');
      assert.equal(locations.saveDirFor(item.slug, ctx), expected);
    }
  }
  if (item.slug === 'medal-of-honor-retro-remake') assert.equal(dir, path.join(ctx.localAppData, 'MOH', 'Saved', 'SaveGames'));
  for (const file of item.included) write(dir, file, 'synthetic old progress / coupled fields ' + file);
  for (const file of item.excluded) write(dir, file, 'old unrelated');
  const policy = locations.policyFor(item.slug, ctx);
  const options = { filter: policy.filter, only: policy.only };
  const saveData = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const snap = await saveData.snapshot(item.slug, 'official', dir, options);
  assert.equal(snap.files, item.included.length);
  for (const file of item.included) write(dir, file, 'new progress / coupled fields');
  for (const file of item.excluded) write(dir, file, 'new unrelated');
  await saveData.restore(item.slug, 'official', dir, snap.id, options);
  for (const file of item.included) assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), 'synthetic old progress / coupled fields ' + file);
  for (const file of item.excluded) assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), 'new unrelated');
  if (item.slug === 'hydorah') assert.match(currentFixes.saves.win32.path.notice, /preferences, which also restore/);
  if (item.slug === 'hurry-curry') assert.match(currentFixes.saves[item.platform].path.notice, /inseparable/);
  assert.match(currentFixes.saves[item.platform].verified, /not gameplay tested/);
  if (['hydorah', 'medal-of-honor-retro-remake'].includes(item.slug)) {
    for (const platform of ['darwin', 'linux']) assert.equal(locations.saveDirFor(item.slug, { ...ctx, platform }), null);
  }
});
