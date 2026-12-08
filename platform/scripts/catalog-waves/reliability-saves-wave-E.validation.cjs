// Synthetic data only. Run from any directory with Node; no game or DB execution.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const repo = path.resolve(__dirname, '../../..');
const wave = require('./reliability-saves-wave-E.json');
const revision = '61c87509a7aa93a183fdb1f6393b00f6ac1475ee';
const tmp = fs.mkdtempSync(path.join(process.env.TEMP || require('node:os').tmpdir(), 'wave-e-roundtrip-'));
const gold = wave.operations.find(x => x.key === 'privateer-gemini-gold').set['launcherInstall.fixes'];
const hurrican = wave.operations.find(x => x.key === 'hurrican').set['launcherInstall.fixes'];
const optout = wave.operations[0].set['installConfig.playbound_installer.fixes'];
assert.equal(wave.operations[0].key, 'privateer-gemini-gold/openprivateer');
function write(root, rel, data) { const dest = path.join(root, rel); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, data); }
function files(root) { return fs.readdirSync(root, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(root, e.name)).map(x => e.name + '/' + x) : [e.name]).sort(); }
function show(file) { return execFileSync('git', ['show', `${revision}:launcher/${file}`], { cwd: repo }); }
const shipped = path.join(tmp, 'shipped');
for (const file of ['services/SaveData.js', 'services/filteredSaves.js', 'services/saveLocations.js', 'services/launchFixes/catalogFixes.js']) write(shipped, file, show(file));
// Use the checkout's installed XML dependency; these recipes do not use XML transforms.
const xmlPackage = require.resolve('@xmldom/xmldom/package.json', { paths: [path.join(repo, 'launcher')] });
fs.cpSync(path.dirname(xmlPackage), path.join(shipped, 'node_modules/@xmldom/xmldom'), { recursive: true });
assert.equal(JSON.parse(show('package.json')).version, '0.3.250');
const processes = show('services/main/processes.js').toString();
assert.match(processes, /exeDir: executable \? path\.dirname\(executable\) : null/);
assert.match(processes, /supportsCloudSaves\(slug, context\)/);
const results = [];
async function suite(label, modules) {
  const loc = require(path.join(modules, 'services/saveLocations'));
  const { mergeFixes } = require(path.join(modules, 'services/launchFixes/catalogFixes'));
  const { createSaveData } = require(path.join(modules, 'services/SaveData'));
  const root = path.join(tmp, label);
  const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const cases = [
    ['gold-win-root', 'privateer-gemini-gold', 'win32', gold, false],
    ['gold-win-bin', 'privateer-gemini-gold', 'win32', gold, true],
    ['gold-mac', 'privateer-gemini-gold', 'darwin', gold],
    ['gold-linux', 'privateer-gemini-gold', 'linux', gold],
    ['hurrican-default', 'hurrican', 'linux', hurrican],
    ['hurrican-xdg', 'hurrican', 'linux', hurrican],
  ];
  for (const [name, slug, platform, fixes, bin] of cases) {
    const fixture = path.join(root, name);
    const home = path.join(fixture, 'home');
    const installDir = path.join(fixture, 'install');
    const exeDir = path.join(installDir, bin ? 'bin' : '');
    fs.mkdirSync(exeDir, { recursive: true });
    const ctx = { fixes, platform, home, exeDir, installDir, xdgDataHome: name === 'hurrican-xdg' ? path.join(fixture, 'custom-data') : '' };
    if (platform === 'win32') {
      assert.equal(loc.saveDirFor(slug, ctx), null);
      write(installDir, 'vegastrike.config', 'synthetic data-root marker');
    }
    const dir = loc.saveDirFor(slug, ctx);
    const expected = slug === 'hurrican' ? path.join(ctx.xdgDataHome || path.join(home, '.local/share'), 'hurrican') : path.join(platform === 'win32' ? installDir : home, '.privgold100');
    assert.equal(dir, expected);
    const policy = loc.policyFor(slug, ctx);
    assert.ok(policy.filter);
    const saves = slug === 'hurrican' ? Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`Savegame${i}.save`, Buffer.from(`original-slot-${i}\0`)])) : { 'save/Pilot': Buffer.from('campaign\0state'), 'save/autosave': Buffer.from('auto\0state'), 'serialized_xml/Pilot/tarsus.csv': Buffer.from('ship,cargo\ntarsus,ore'), 'serialized_xml/autosave/tarsus.csv': Buffer.from('ship,cargo\ntarsus,food') };
    const excluded = slug === 'hurrican' ? ['Hurrican.cfg', 'Hurrican.hsl', 'auth.json', 'logs/run.log', 'Savegame10.save', 'Savegame0.save.bak'] : ['vegastrike.config', 'save.4.x.txt', 'auth.json', 'generatedbsp/cache', 'logs/run.log', 'serialized_xml/Pilot/preferences.ini'];
    for (const [rel, bytes] of Object.entries(saves)) write(dir, rel, bytes);
    for (const rel of excluded) write(dir, rel, 'old-preferences-or-fake-auth');
    const snap = await sd.snapshot(slug, 'official', dir, { ...policy, reason: name });
    assert.equal(snap.status, 'captured');
    assert.deepEqual(files(snap.dir).filter(x => x !== '.playbound-snapshot.json'), Object.keys(saves).sort());
    for (const rel of Object.keys(saves)) write(dir, rel, 'progressed');
    for (const rel of excluded) write(dir, rel, `new-preferences-or-fake-auth:${rel}`);
    const later = slug === 'hurrican' ? null : 'save/Later';
    if (later) write(dir, later, 'new campaign');
    const restored = await sd.restore(slug, 'official', dir, snap.id, policy);
    assert.equal(restored.status, 'restored'); assert.ok(restored.safetySnapshot);
    for (const [rel, bytes] of Object.entries(saves)) assert.deepEqual(fs.readFileSync(path.join(dir, rel)), bytes);
    for (const rel of excluded) assert.equal(fs.readFileSync(path.join(dir, rel), 'utf8'), `new-preferences-or-fake-auth:${rel}`);
    if (later) assert.equal(fs.existsSync(path.join(dir, later)), false);
    const safety = path.join(sd.gameRoot(slug, 'official'), restored.safetySnapshot);
    for (const rel of Object.keys(saves)) assert.equal(fs.readFileSync(path.join(safety, rel), 'utf8'), 'progressed');
    for (const rel of excluded) assert.equal(fs.existsSync(path.join(safety, rel)), false);
    // Exercise metadata-based filter recovery too, restoring the safety snapshot.
    await sd.restore(slug, 'official', dir, restored.safetySnapshot);
    for (const rel of Object.keys(saves)) assert.equal(fs.readFileSync(path.join(dir, rel), 'utf8'), 'progressed');
    for (const rel of excluded) assert.equal(fs.readFileSync(path.join(dir, rel), 'utf8'), `new-preferences-or-fake-auth:${rel}`);
    if (later) assert.equal(fs.readFileSync(path.join(dir, later), 'utf8'), 'new campaign');
    assert.equal(fs.existsSync(path.join(dir, '.playbound-snapshot.json')), false);
    await assert.rejects(sd.restore(slug, 'other-edition', dir, snap.id), /not found/);
    assert.equal((await sd.list(slug, 'other-edition')).length, 0);
    results.push(`${label}/${name}: snapshot, restore, safety undo, exclusions, edition history passed`);
  }
  for (const platform of ['win32', 'darwin', 'linux']) {
    const ctx = { fixes: mergeFixes(gold, optout), platform };
    assert.equal(loc.supportsCloudSaves('privateer-gemini-gold', ctx), false);
    assert.equal(loc.saveDirFor('privateer-gemini-gold', ctx), null);
  }
  assert.equal((await sd.list('privateer-gemini-gold', 'openprivateer')).length, 0);
  assert.equal(loc.supportsCloudSaves('hurrican', { fixes: hurrican, platform: 'win32' }), false);
  assert.equal(loc.saveDirFor('privateer-gemini-gold', { fixes: gold, platform: 'win32', installDir: root }), null);
  results.push(`${label}: OpenPrivateer opt-out on all platforms; no guessed Windows executable; unsupported Hurrican Windows passed`);
}
(async () => {
  await suite('checkout', path.join(repo, 'launcher'));
  await suite('v0.3.250', shipped);
  const report = { passed: true, revision, launcherVersion: '0.3.250', hostPlatform: process.platform, fixtureRoot: tmp, results, limitation: 'Synthetic bytes on host filesystem with platform contexts; no native Mac/Linux game execution, game-format validation or gameplay restore.' };
  fs.writeFileSync(path.join(tmp, 'result.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
