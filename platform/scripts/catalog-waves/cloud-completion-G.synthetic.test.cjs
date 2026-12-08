// Offline synthetic fixtures only. Never launches games or connects to a database.
// Run from any directory: node --test <this file>
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const locations = require('../../../launcher/services/saveLocations');
const { createSaveData } = require('../../../launcher/services/SaveData');
const { mergeFixes } = require('../../../launcher/services/launchFixes/catalogFixes');
const wave = require('./cloud-completion-G.json');
const operation = key => wave.operations.find(op => op.key === key);
const value = op => Object.values(op.set)[0];
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-cloud-g-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function write(root, file, content) {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}
async function roundTrip(t, slug, edition, ctx, files, excluded) {
  const root = fixture(t);
  const dir = locations.saveDirFor(slug, ctx);
  assert.ok(dir);
  for (const file of files) write(dir, file, 'original:' + file);
  for (const file of excluded) write(dir, file, 'keep:' + file);
  const filter = locations.policyFor(slug, ctx).filter;
  const service = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const snap = await service.snapshot(slug, edition, dir, { filter });
  assert.equal(snap.status, 'captured');
  assert.equal(snap.files, files.length);
  for (const file of files) write(dir, file, 'changed');
  for (const file of excluded) write(dir, file, 'latest:' + file);
  await service.restore(slug, edition, dir, snap.id, { filter });
  for (const file of files) assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), 'original:' + file);
  for (const file of excluded) assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), 'latest:' + file);
  fs.rmSync(dir, { recursive: true });
  await service.restore(slug, edition, dir, snap.id, { filter });
  for (const file of files) assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), 'original:' + file);
  for (const file of excluded) assert.equal(fs.existsSync(path.join(dir, file)), false);
}
for (const platform of ['win32', 'darwin', 'linux', 'linux-custom']) {
  test('DevilutionX SaveData round trip: ' + platform, async t => {
    const home = fixture(t);
    const fixes = value(operation('diablo-hellfire/devilutionx'));
    const ctx = { home, executable: path.join(home, 'devilutionx'), appData: path.join(home, 'roaming'), platform: platform.split('-')[0],
      xdgDataHome: platform === 'linux-custom' ? path.join(home, 'custom-data') : '', fixes };
    const dir = locations.saveDirFor('diablo-hellfire', ctx);
    const expected = platform === 'darwin' ? path.join(home, 'Library/Application Support/diasurgical/devilution')
      : platform.startsWith('linux') ? path.join(ctx.xdgDataHome || path.join(home, '.local/share'), 'diasurgical/devilution')
      : path.join(ctx.appData, 'diasurgical/devilution');
    assert.equal(dir, expected);
    const files = fixes.saves.win32.path.files.map(p => p.replace('*', '0'));
    await roundTrip(t, 'diablo-hellfire', 'devilutionx', ctx, files,
      ['diablo.ini', 'DIABDAT.MPQ', 'debug.log', 'single_0.sv.bak', 'demo_0_reference_single_0.sv', 'nested/single_0.sv', 'single_0_sv/hero']);
  });
}
test('DevilutionX invalid XDG path fails closed; original engine inherits no port recipe', t => {
  const home = fixture(t);
  const op = operation('diablo-hellfire/devilutionx');
  const fixes = value(op);
  assert.equal(locations.saveDirFor('diablo-hellfire', { home, executable: path.join(home, 'devilutionx'), platform: 'linux', xdgDataHome: 'relative', fixes }), null);
  assert.equal(locations.saveDirFor('diablo-hellfire', { home, platform: 'linux', fixes: {} }), null);
  assert.deepEqual(fixes.saves.win32, Object.values(op.expected)[0].saves.win32);
});
for (const layout of ['launcher', 'mod-entry']) {
  test('GoldenEye SaveData round trip with ' + layout, async t => {
    const root = fixture(t);
    const sourceMods = path.join(root, 'steamapps/sourcemods');
    write(sourceMods, 'gesource_uninstall.exe', 'synthetic marker, never executed');
    write(sourceMods, 'gesource/gameinfo.txt', 'fixture');
    const exeDir = layout === 'launcher' ? sourceMods : path.join(sourceMods, 'gesource');
    const ctx = { exeDir, installDir: root, platform: 'win32', fixes: value(operation('goldeneye-source')) };
    assert.equal(locations.saveDirFor('goldeneye-source', ctx), path.join(sourceMods, 'gesource'));
    await roundTrip(t, 'goldeneye-source', 'official', ctx, ['gamestate.txt', 'gesdata.txt'],
      ['cfg/config.cfg', 'gameinfo.txt', 'server.cfg', 'nested/gamestate.txt', 'console.log']);
  });
}
test('GoldenEye missing/wrong root and non-Windows platforms fail closed', t => {
  const root = fixture(t);
  const fixes = value(operation('goldeneye-source'));
  const sdk = path.join(root, 'steamapps/common/Source SDK Base 2007');
  fs.mkdirSync(sdk, { recursive: true });
  const ctx = { exeDir: sdk, installDir: root, platform: 'win32', fixes };
  assert.equal(locations.saveDirFor('goldeneye-source', ctx), null);
  for (const platform of ['darwin', 'linux']) assert.equal(locations.saveDirFor('goldeneye-source', { ...ctx, platform }), null);
  assert.deepEqual(fixes.extraExePaths, Object.values(operation('goldeneye-source').expected)[0].extraExePaths);
  const sourceMods = path.join(root, 'steamapps/sourcemods');
  write(sourceMods, 'gesource_uninstall.exe', 'fixture');
  fs.symlinkSync(sdk, path.join(sourceMods, 'gesource'), 'junction');
  assert.equal(locations.saveDirFor('goldeneye-source', { ...ctx, exeDir: sourceMods }), null);
});
test('provider-owned progress has no filesystem save target or legacy fallback', () => {
  for (const slug of ['dota-2', 'dragons-dogma-online', 'goose-goose-duck']) {
    const fixes = value(operation(slug));
    for (const platform of ['win32', 'darwin', 'linux']) {
      assert.equal(locations.supportsCloudSaves(slug, { fixes: mergeFixes(fixes, {}), platform }), false);
      assert.equal(locations.saveDirFor(slug, { fixes, platform }), null);
    }
  }
});

const extraCases = [
  ...['root', 'dx', 'hellfire'].map(layout => ({ slug: 'diablo-hellfire', platform: 'win32', layout,
    files: layout === 'hellfire' ? ['single_0.hsv'] : ['single_0.sv', 'multi_0.sv', ...(layout === 'root' ? ['dx/single_1.sv', 'hellfire/single_2.hsv'] : [])],
    excluded: ['diablo.ini', 'DIABDAT.MPQ', 'notes.txt', 'other/single_0.sv'] })),
  { slug: 'double-dragon-trilogy', platform: 'win32', files: ['UserDefault.xml', ...['1', '2', '3'].flatMap(n => ['dd' + n + '_missionunlock', 'dd' + n + '_highscores_arcade', 'dd' + n + '_highscores_story'])],
    excluded: ['crash.dmp', 'auth.token', 'nested/dd1_missionunlock', 'UserDefault.xml.bak'] },
  ...['root', 'DOSBOX'].map(layout => ({ slug: 'dungeon-keeper-gold', platform: 'win32', layout,
    files: ['game0000.sav', 'continue.sav', 'scores.dat'], excluded: [] })),
  { slug: 'f-e-a-r-platinum', platform: 'win32', files: ['Monolith Productions/FEAR/Save/Profile000/SinglePlayer/Save001/Save.dat', 'Monolith Productions/FEAR/Save/Profile000/SinglePlayer/Save001.ini', 'TimeGate Studios/FEARXP/Save/Profile000/SinglePlayer/AutoSave.sav', 'TimeGate Studios/FEARXP2/Save/Profile000/SinglePlayer/Save001.sav'],
    excluded: ['Monolith Productions/FEAR/settings.cfg', 'Monolith Productions/FEAR/Save/Profile001/SinglePlayer/Save001.sav', 'private.txt', 'TimeGate Studios/FEARXP/settings.cfg'] },
  ...['win32', 'darwin', 'linux'].map(platform => ({ slug: 'fountains', platform,
    files: ['slot1.fsave', 'slots/slot2.fsave'], excluded: ['settings.cfg', 'player.log', 'slot1.fsave.bak', 'account.token'] })),
  ...['win32', 'darwin', 'linux'].map(platform => ({ slug: 'flightgear', platform,
    files: ['c172p.xml', 'org.flightgear.fgaddon.stable_2024.f15c.xml'], excluded: ['fgfs.log', 'auth.token', 'custom/flight.xml'] })),
  ...['root', 'Launcher'].map(layout => ({ slug: 'ground-control-2-operation-exodus', platform: 'win32', layout,
    files: ['0/mission.gciisave', '0/0.profile', '1/auto.gciisave', '1/1.profile'],
    excluded: ['login.ini', '0/readme.txt', '0/nested/secret.profile', '0/auth.token'] })),
];
for (const c of extraCases) {
  test('prepared community/shipped recipe round trip: ' + c.slug + '/' + c.platform + '/' + (c.layout || 'default'), async t => {
    const root = fixture(t);
    const gameRoot = path.join(root, 'game');
    fs.mkdirSync(gameRoot);
    const exeDir = !c.layout || c.layout === 'root' ? gameRoot : path.join(gameRoot, c.layout);
    fs.mkdirSync(exeDir, { recursive: true });
    const fixes = value(operation(c.slug));
    const ctx = { platform: c.platform, home: root, appData: path.join(root, 'roaming'), localAppData: path.join(root, 'local'),
      executable: path.join(exeDir, c.platform === 'win32' ? 'fixture.exe' : 'native-fixture'), exeDir, installDir: gameRoot, xdgDataHome: '', fixes };
    if (c.slug === 'f-e-a-r-platinum') {
      const previous = process.env.PUBLIC;
      process.env.PUBLIC = path.join(root, 'Public');
      t.after(() => { if (previous === undefined) delete process.env.PUBLIC; else process.env.PUBLIC = previous; });
    }
    if (c.slug === 'dungeon-keeper-gold') {
      assert.equal(locations.saveDirFor(c.slug, ctx), null);
      write(gameRoot, 'KEEPER.CFG', 'game settings, unchanged');
    }
    if (c.slug === 'ground-control-2-operation-exodus') {
      assert.equal(locations.saveDirFor(c.slug, ctx), null);
      write(gameRoot, 'gcii.exe', 'synthetic anchor, never executed');
    }
    await roundTrip(t, c.slug, c.slug === 'ground-control-2-operation-exodus' && c.layout === 'Launcher' ? 'playbound-essentials' : 'official', ctx, c.files, c.excluded);
    if (c.slug === 'dungeon-keeper-gold') assert.equal(fs.readFileSync(path.join(gameRoot, 'KEEPER.CFG'), 'utf8'), 'game settings, unchanged');
  });
}
test('cross-engine editions replace base saves; unrelated FEAR fix stays intact', t => {
  const root = fixture(t);
  const fear = value(operation('f-e-a-r-platinum'));
  const evo = value(operation('f-e-a-r-platinum/fear-evo-combat-evolved'));
  assert.equal(locations.saveDirFor('f-e-a-r-platinum', { fixes: mergeFixes(fear, evo), platform: 'win32' }), null);
  assert.deepEqual(fear.storeFolderNames, Object.values(operation('f-e-a-r-platinum').expected)[0].storeFolderNames);
  const original = value(operation('diablo-hellfire'));
  const port = value(operation('diablo-hellfire/devilutionx'));
  assert.deepEqual(mergeFixes(original, port).saves, port.saves);
  const research = require('./cloud-completion-G.research.json');
  const keeper = research.games.find(g => g.slug === 'dungeon-keeper-gold').editions.find(e => e.slug === 'keeperfx').installConfig.playbound_installer.fixes;
  assert.deepEqual(mergeFixes(value(operation('dungeon-keeper-gold')), keeper).saves, keeper.saves);
  for (const slug of ['diablo-hellfire', 'double-dragon-trilogy', 'dungeon-keeper-gold', 'f-e-a-r-platinum', 'ground-control-2-operation-exodus']) {
    for (const platform of ['darwin', 'linux']) assert.equal(locations.saveDirFor(slug, { home: root, exeDir: root, fixes: value(operation(slug)), platform }), null);
  }
});
test('new Unix profiles require an actual native executable and reject Windows/Wine routing', t => {
  const home = fixture(t);
  for (const key of ['diablo-hellfire/devilutionx', 'fountains', 'flightgear']) {
    const fixes = value(operation(key));
    for (const platform of ['darwin', 'linux']) {
      assert.equal(fixes.saves[platform].path.directory.requires, 'native-runtime');
      const ctx = { home, appData: home, platform, xdgDataHome: '', fixes };
      assert.equal(locations.saveDirFor(key.split('/')[0], ctx), null);
      for (const name of ['game.exe', 'GAME.EXE', 'game.com']) assert.equal(locations.saveDirFor(key.split('/')[0], { ...ctx, executable: path.join(home, name) }), null);
      assert.ok(locations.saveDirFor(key.split('/')[0], { ...ctx, executable: path.join(home, 'native-game') }));
    }
  }
});
