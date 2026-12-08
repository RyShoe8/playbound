// Source-reviewed catalog policies, not gameplay or real save-file verification.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-I.json');
const research = require('../../platform/scripts/catalog-waves/cloud-completion-I.research.json');
const locations = require('./saveLocations');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSaveData } = require('./SaveData');
const { mergeFixes } = require('./launchFixes/catalogFixes');

const assigned = ['project-celeste', 'red-eclipse', 'regular-human-basketball',
  'relic-hunters-zero-remix', 'renegade-x', 'risk-of-rain-2',
  'shadow-warrior-classic-complete', 'slapshot-rebound', 'soccer-brawl',
  'sport-animals', 'star-wars-fate-of-the-galaxy', 'star-wars-galactic-battlegrounds-saga'];

test('every assigned game and public edition has an explicit reviewed outcome', () => {
  assert.deepEqual(research.games.map(g => g.slug).sort(), [...assigned].sort());
  assert.equal(research.publicSnapshots.length, assigned.length);
  for (const game of research.games) {
    const snapshot = research.publicSnapshots.find(s => s.slug === game.slug);
    const editions = Array.isArray(snapshot.editions) ? snapshot.editions : snapshot.editions.editions;
    assert.deepEqual(game.editions.map(e => e.slug).sort(), editions.map(e => e.slug).sort());
    assert.ok(game.sources.length && game.platformAndEditionLimitations);
    assert.equal(Object.hasOwn(game, 'previousFinding'), false, 'no superseded blocker narrative');
    assert.match(game.verification, /not gameplay tested/);
    if (game.status === 'blocked') assert.ok(game.unblockRequirement.length > 50);
  }
});

test('ready recipes are proposed while actual blockers remain inactive', () => {
  assert.equal(wave.operations.length, 10);
  for (const game of research.games) {
    const proposal = game.proposalWave ? require('../../platform/scripts/catalog-waves/' + game.proposalWave) : wave;
    const ops = proposal.operations.filter(op => op.key === game.slug);
    assert.equal(ops.length, game.status === 'blocked' ? 0 : 1);
  }
  assert.deepEqual(wave.operations.filter(op => op.kind === 'edition').map(op => op.key),
    ['star-wars-galactic-battlegrounds-saga/expanding-fronts']);
});

for (const op of wave.operations) {
  test(`${op.key}: exact public guard preserves unrelated fixes and platform restrictions`, () => {
    const [slug, edition] = op.key.split('/');
    const snapshot = research.publicSnapshots.find(s => s.slug === slug);
    const before = (edition ? snapshot.editions.editions.find(e => e.slug === edition)
      .installConfig.playbound_installer.fixes : snapshot.install.fixes) ?? null;
    // fixes is a Mixed schema field: the wave validator rejects dotted saves.
    // Exact parent guards plus this non-save equality check constrain the diff.
    const field = edition ? 'installConfig.playbound_installer.fixes' : 'launcherInstall.fixes';
    assert.deepEqual(Object.keys(op.expected), [field]);
    assert.deepEqual(Object.keys(op.set), [field]);
    assert.deepEqual(op.expected[field], before);
    const after = op.set[field];
    const { saves, ...unrelated } = after;
    const { saves: ignoredOldSaves, ...previousUnrelated } = before || {};
    assert.deepEqual(unrelated, previousUnrelated);
    if (!before) assert.deepEqual(Object.keys(after), ['saves'], 'null parent initialization changes only saves');
    for (const platform of saves === false ? ['win32', 'darwin', 'linux'] : ['darwin', 'linux']) {
      for (const executable of ['game.exe', 'native-game']) {
        const context = { platform, executable, fixes: after };
        assert.equal(locations.saveDirFor(slug, context), null);
        assert.equal(locations.supportsCloudSaves(slug, context), false);
      }
    }
    if (saves !== false) {
      assert.match(saves.win32.verified, /not gameplay tested/);
      assert.ok(saves.win32.notice.length > 50);
    }
  });
}

// Reusable real-filesystem contract for a source-reviewed filtered recipe.
// Bytes are synthetic, never read from the user's saves or game profiles.
function roundTripFixture(key, included, excluded) {
  test(`${key}: filtered snapshot/restore, missing marker, preferences and exclusions`, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-wave-I-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const op = wave.operations.find(o => o.key === key);
    const fixes = Object.values(op.set)[0];
    const rule = fixes.saves.win32;
    const directory = rule.path.directory;
    const exeDir = path.join(root, 'game', key.startsWith('shadow-warrior') ? 'DOSBOX' : '');
    fs.mkdirSync(exeDir, { recursive: true });
    const ctx = { platform: 'win32', executable: path.join(exeDir, 'game.exe'), exeDir,
      installDir: path.join(root, 'wrong-install-dir'), localAppData: path.join(root, 'local'), fixes };
    if (typeof directory === 'object') {
      assert.equal(locations.saveDirFor(key, ctx), null, 'missing marker fails closed');
      const markerRoot = key.startsWith('shadow-warrior') ? path.dirname(exeDir) : exeDir;
      fs.writeFileSync(path.join(markerRoot, directory.marker), 'synthetic package marker');
    }
    const saveDir = locations.saveDirFor(key, ctx);
    assert.ok(saveDir && saveDir.startsWith(root));
    assert.equal(fs.existsSync(saveDir), false, 'resolver does not create save folders');
    const write = (relative, value) => {
      const dest = path.join(saveDir, relative);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, value);
    };
    for (const relative of included) write(relative, 'old progress and coupled preferences');
    for (const relative of excluded) write(relative, 'unrelated local data');
    const outside = path.join(root, 'launcher-account.token');
    fs.writeFileSync(outside, 'synthetic credential sentinel');
    const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
    const filter = locations.policyFor(key, ctx).filter;
    const snapshot = await sd.snapshot(key.replace('/', '-'), null, saveDir, { filter });
    assert.equal(snapshot.status, 'captured');
    assert.equal(snapshot.files, included.length);
    for (const relative of included) {
      assert.equal(fs.readFileSync(path.join(saveDir, relative), 'utf8'), 'old progress and coupled preferences',
        'backup never changes settings');
      write(relative, 'new progress and new coupled preferences');
    }
    await sd.restore(key.replace('/', '-'), null, saveDir, snapshot.id, { filter });
    for (const relative of included) assert.equal(fs.readFileSync(path.join(saveDir, relative), 'utf8'), 'old progress and coupled preferences');
    for (const relative of excluded) assert.equal(fs.readFileSync(path.join(saveDir, relative), 'utf8'), 'unrelated local data');
    assert.equal(fs.readFileSync(outside, 'utf8'), 'synthetic credential sentinel');
    assert.equal(locations.saveDirFor(key, { ...ctx, fixes: {} }), null, 'removed recipe stays removed');
    assert.equal(locations.saveDirFor(key, { ...ctx, fixes: { saves: false } }), null);
    assert.equal(locations.saveDirFor(key, { ...ctx, platform: 'linux' }), null, 'Windows route does not use native host roots');
  });
}

roundTripFixture('relic-hunters-zero-remix', ['saveData.ini'], ['achievements.ini', 'account.token', 'settings.ini', 'Workshop/item.dat']);
roundTripFixture('shadow-warrior-classic-complete', ['GAME0.SAV', 'game9.sav'], ['SW.CFG', 'game99.sav', 'demo.dmo']);
roundTripFixture('star-wars-fate-of-the-galaxy', ['Pilot.FotG.csg', 'Pilot.json'], ['launcher.token', 'fs2_open.ini', 'logs/debug.log']);
roundTripFixture('star-wars-galactic-battlegrounds-saga', ['slot.gam', 'auto.gax', 'clone.ga1'], ['expansion.ga2', 'player.nf1', 'demo.mg1', 'multi/session.ga1']);
roundTripFixture('star-wars-galactic-battlegrounds-saga/expanding-fronts', ['campaign.ga2'], ['base.gam', 'base.gax', 'clone.ga1', 'player.nf2']);

test('Expanding Fronts replaces the base save format instead of inheriting it', () => {
  const base = wave.operations.find(o => o.key === 'star-wars-galactic-battlegrounds-saga').set['launcherInstall.fixes'];
  const edition = wave.operations.find(o => o.kind === 'edition').set['installConfig.playbound_installer.fixes'];
  const merged = mergeFixes(base, edition);
  assert.deepEqual(merged.saves.win32.path.files, ['*.ga2']);
  assert.equal(merged.saves.win32.path.directory.marker, 'battlegrounds_x2.exe');
});

test('research recipes and edition overrides exactly match the final wave', () => {
  for (const game of research.games) {
    if (game.recipe) {
      const source = game.proposalWave ? require('../../platform/scripts/catalog-waves/' + game.proposalWave) : wave;
      const op = source.operations.find(o => o.key === game.slug);
      assert.deepEqual(op.set['launcherInstall.fixes'].saves, game.recipe);
    }
    for (const [edition, recipe] of Object.entries(game.editionRecipes || {})) {
      const op = wave.operations.find(o => o.key === `${game.slug}/${edition}`);
      assert.deepEqual(op.set['installConfig.playbound_installer.fixes'].saves, recipe);
    }
  }
  const shadow = research.games.find(g => g.slug === 'shadow-warrior-classic-complete');
  assert.equal(shadow.recipe.win32.path.directory.child, '.');
  assert.deepEqual(shadow.recipe.win32.path.files, ['game?.sav', 'dragon/game?.sav']);
  assert.equal(research.deferredRecipes[0].recipe.win32.path.directory.child, '.');
});
