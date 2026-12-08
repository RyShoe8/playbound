'use strict';
// Independent release-safety checks. All worlds and runtime markers are synthetic.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { createSaveData } = require('./SaveData');
const { createLuantiSaveData } = require('./luantiSaveDataAdapter');
const { bindRuntime, DISTRIBUTION } = require('./luantiRuntimeBinding');
const worlds = require('./luantiWorldSaves');

test('actual G3 Luanti recipes fail closed in the pre-capability launcher', () => {
  const syncFs = require('node:fs');
  const Module = require('node:module');
  const filename = path.join(__dirname, 'saveLocations.js');
  const legacy = new Module(filename, module);
  legacy.filename = filename; legacy.paths = Module._nodeModulePaths(__dirname);
  legacy._compile(syncFs.readFileSync(path.join(__dirname, 'fixtures/saveLocations-pre-cloud-completion.txt'), 'utf8'), filename);
  const wave = require('../../platform/scripts/catalog-waves/cloud-completion-G3-luanti.requires-launcher.json');
  for (const operation of wave.operations) {
    const fixes = operation.set['launcherInstall.fixes'] ?? operation.set['installConfig.playbound_installer.fixes'] ?? operation.set.installConfig?.playbound_installer?.fixes;
    assert.ok(fixes?.saves, operation.key);
    const context = { platform: 'win32', fixes,
      installDir: __dirname, exeDir: __dirname, executable: path.join(__dirname, 'luanti.exe') };
    // Older launchers reject the envelope because it has no generic files
    // allowlist; they must not fall back to the bundled whole-world profile.
    assert.throws(() => legacy.exports.saveDirFor('luanti', context), /Invalid filtered save paths/, operation.key);
    const selectorOnly = structuredClone(fixes);
    selectorOnly.saves.win32.path = fixes.saves.win32.path.directory;
    assert.equal(legacy.exports.saveDirFor('luanti', { ...context, fixes: selectorOnly }), null, operation.key);
  }
});

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-luanti-review-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const worldsRoot = path.join(root, 'worlds');
  const world = path.join(worldsRoot, 'one');
  await fs.mkdir(world, { recursive: true });
  await fs.writeFile(path.join(world, 'world.mt'), 'gameid = test\nbackend = sqlite3\nplayer_backend = sqlite3\nmod_storage_backend = sqlite3\nauth_backend = sqlite3\n');
  await fs.writeFile(path.join(world, 'map_meta.txt'), 'mg_name = v7\nseed = 42\nwater_level = 1\nmapgen_limit = 31000\nmg_flags = caves,dungeons,light,decorations,biomes,ores\nchunksize = 5\n[end_of_params]\n');
  await fs.writeFile(path.join(world, 'env_meta.txt'), 'game_time = 42\ntime_of_day = 6000\nEnvArgsEnd\n');
  for (const name of worlds.DATABASES) {
    const db = new DatabaseSync(path.join(world, name));
    try { db.exec("CREATE TABLE progress (value TEXT); INSERT INTO progress VALUES ('saved')"); } finally { db.close(); }
  }
  const saveData = createSaveData({ snapshotRoot: path.join(root, 'history') });
  let held = false;
  const withClosedWorlds = async work => {
    assert.equal(held, false); held = true;
    try { return await work(); } finally { held = false; }
  };
  const adapter = createLuantiSaveData({ saveData, scratchRoot: root, withClosedWorlds,
    resolveWorldsRoot: () => worldsRoot, validateDependencies: () => held,
    assertCurrent: () => assert.equal(held, true) });
  return { root, world, worldsRoot, saveData, adapter, withClosedWorlds };
}

for (const corruption of ['metadata-only world', 'truncated SQLite magic header']) {
  test(`real restore rejects ${corruption} before changing live progress`, async t => {
    const f = await fixture(t);
    const snap = await f.adapter.snapshot('fixture', 'official', f.worldsRoot);
    if (corruption === 'metadata-only world') {
      for (const name of worlds.DATABASES) await fs.unlink(path.join(snap.dir, 'one', name));
    } else {
      await fs.writeFile(path.join(snap.dir, 'one/map.sqlite'), Buffer.from('SQLite format 3\0'));
    }
    const before = await fs.readFile(path.join(f.world, 'map.sqlite'));
    await assert.rejects(f.adapter.restore('fixture', 'official', f.worldsRoot, snap.id), /Luanti|snapshot|archive|database/i);
    assert.deepEqual(await fs.readFile(path.join(f.world, 'map.sqlite')), before);
  });
}

test('fresh-world restore preserves closed-world exclusion and needs projected metadata', async t => {
  const f = await fixture(t);
  const snap = await f.adapter.snapshot('fixture', 'official', f.worldsRoot);
  await fs.rm(f.worldsRoot, { recursive: true });
  assert.equal((await f.adapter.restore('fixture', 'official', f.worldsRoot, snap.id)).status, 'restored');
  await fs.rm(f.worldsRoot, { recursive: true });
  await fs.unlink(path.join(snap.dir, 'one/env_meta.txt'));
  await assert.rejects(f.adapter.restore('fixture', 'official', f.worldsRoot, snap.id), { code: 'LUANTI_FRESH_WORLD_METADATA_REQUIRED' });
  await assert.rejects(fs.stat(f.worldsRoot), { code: 'ENOENT' });
});

async function runtimeFixture(t) {
  const f = await fixture(t);
  for (const name of ['bin', 'builtin', 'games/test']) await fs.mkdir(path.join(f.root, name), { recursive: true });
  for (const name of ['bin/luanti.exe', 'builtin/init.lua', 'games/test/game.conf']) await fs.writeFile(path.join(f.root, name), 'synthetic unverified contents');
  const options = { descriptor: { version: 1, distribution: DISTRIBUTION },
    contextFor: () => ({ platform: 'win32', executable: path.join(f.root, 'bin/luanti.exe'), launchArgs: [] }),
    saveData: f.saveData, scratchRoot: f.root, withClosedWorlds: f.withClosedWorlds,
    assertCurrent() {}, validateDependencies: () => true };
  return { ...f, options };
}

test('catalog distribution label and filenames cannot establish reviewed RUN_IN_PLACE build', async t => {
  const f = await runtimeFixture(t);
  assert.throws(() => bindRuntime(f.options), /runtime|build|distribution|identity/i);
});

test('runtime dependency removal after restore staging rejects before live database mutation', async t => {
  // This positive routing fixture explicitly supplies synthetic build proof. The
  // preceding test still exercises rejection of an unverified real binding.
  t.mock.method(require('./luantiPortableIdentity'), 'assertReviewedExecutable', () => {});
  const f = await runtimeFixture(t);
  const binding = bindRuntime(f.options);
  const snap = await binding.adapter.snapshot('fixture', 'official', binding.directory);
  const db = new DatabaseSync(path.join(f.world, 'map.sqlite'));
  try { db.exec("UPDATE progress SET value='keep current'"); } finally { db.close(); }
  const before = await fs.readFile(path.join(f.world, 'map.sqlite'));
  const originalOpen = fs.open;
  let removed = false;
  t.mock.method(fs, 'open', async function(file, ...args) {
    const handle = await originalOpen.call(this, file, ...args);
    if (!removed && String(file).includes('.playbound-luanti-restore-') && path.basename(String(file)) === 'new-0') {
      removed = true;
      await fs.unlink(path.join(f.root, 'games/test/game.conf'));
    }
    return handle;
  });
  await assert.rejects(binding.adapter.restore('fixture', 'official', binding.directory, snap.id), /dependenc|runtime|changed/i);
  assert.equal(removed, true, 'exercise the actual transactional staging boundary');
  assert.deepEqual(await fs.readFile(path.join(f.world, 'map.sqlite')), before);
});
