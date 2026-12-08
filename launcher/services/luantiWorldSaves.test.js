const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const saves = require('./luantiWorldSaves');
const metadata = 'gameid = minetest\nbackend = sqlite3\nplayer_backend = sqlite3\nmod_storage_backend = sqlite3\nauth_backend = sqlite3\n';
async function fixture(t) { const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-luanti-')); t.after(() => fs.rm(root, { recursive: true, force: true })); const worldsRoot = path.join(root, 'worlds'); await fs.mkdir(worldsRoot); return { root, worldsRoot, stagingRoot: path.join(root, 'stage'), withClosedWorlds: work => work(), validateDependencies: () => true }; }
async function world(options, name = 'one', text = metadata) {
 const dir = path.join(options.worldsRoot, name); await fs.mkdir(dir); await fs.writeFile(path.join(dir, 'world.mt'), text);
 for (const file of saves.DATABASES) { const db = new DatabaseSync(path.join(dir, file)); db.exec('CREATE TABLE progress (value TEXT); INSERT INTO progress VALUES (\'original\')'); db.close(); }
 await fs.writeFile(path.join(dir, 'auth.sqlite'), 'SECRET PASSWORD VERIFIER');
 await fs.writeFile(path.join(dir, 'minetest.conf'), 'password=SECRET');
 return dir;
}
function value(file) { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('SELECT value FROM progress').get().value; } finally { db.close(); } }
test('projects exact metadata and omits unknown keys/credentials', () => {
 const result = saves.parseMetadata(metadata + 'pgsql_connection = host=x password=SECRET\nmy_mod.token = SECRET\nload_mod_tools = true\n');
 assert.ok(!result.canonical.includes('SECRET')); assert.deepEqual(result.enabledMods, ['tools']);
 assert.deepEqual(saves.parseMetadata(result.canonical, { projected: true }), result);
});
for (const edit of [s => s.replace('backend = sqlite3', 'backend = postgresql'), s => s.replace('player_backend = sqlite3\n', ''), s => s.replace('auth_backend = sqlite3', 'auth_backend = files'), s => s + 'readonly_backend = sqlite3\n', s => s + 'load_mod_tools = /private/mods\n', s => s + 'custom_backend = sqlite3\n', s => s + 'backend = sqlite3\n']) test('rejects unsupported or ambiguous metadata ' + String(edit), () => { assert.throws(() => saves.parseMetadata(edit(metadata)), /Luanti save rejected/); });
test('bounded/fatal UTF8 metadata reads', () => { assert.throws(() => saves.parseMetadata(Buffer.alloc(65537))); assert.throws(() => saves.parseMetadata(Buffer.from([0xff]))); });
test('validates ALL worlds before staging, no partial publication', async t => {
 const o = await fixture(t); await world(o); await world(o, 'two', metadata.replace('mod_storage_backend = sqlite3', 'mod_storage_backend = postgresql'));
 await assert.rejects(saves.stageSnapshot(o), { code: 'LUANTI_BACKEND' }); await assert.rejects(fs.stat(o.stagingRoot), { code: 'ENOENT' });
});
test('closed SQLite snapshot ignores harmless root files and excludes auth/settings', async t => {
 const o = await fixture(t); await world(o, 'one', metadata + 'pgsql_connection = password=SECRET\ncreative_mode = true\n');
 await fs.writeFile(path.join(o.worldsRoot, '.DS_Store'), 'ignored'); await fs.writeFile(path.join(o.worldsRoot, 'desktop.ini'), 'ignored');
 let held = false; o.withClosedWorlds = async work => { held = true; try { return await work(); } finally { held = false; } }; o.validateDependencies = () => held;
 await saves.stageSnapshot(o); assert.equal(held, false);
 assert.deepEqual((await fs.readdir(path.join(o.stagingRoot, 'one'))).sort(), [...saves.DATABASES, 'world.mt'].sort());
 assert.ok(!(await fs.readFile(path.join(o.stagingRoot, 'one/world.mt'), 'utf8')).includes('SECRET'));
 assert.equal(value(path.join(o.stagingRoot, 'one/map.sqlite')), 'original');
});
test('missing lifecycle/dependencies and unknown ownership fail closed', async t => { const o = await fixture(t); await world(o); await assert.rejects(saves.stageSnapshot({ ...o, withClosedWorlds: undefined }), { code: 'LUANTI_LIFECYCLE_CONTRACT' }); await assert.rejects(saves.stageSnapshot({ ...o, validateDependencies: () => false }), { code: 'LUANTI_DEPENDENCIES' }); });
test('symlink world, hardlinked database and malformed SQLite rejected', async t => {
 const o = await fixture(t), dir = await world(o); await fs.symlink(dir, path.join(o.worldsRoot, 'linked'), 'junction'); await assert.rejects(saves.stageSnapshot(o), { code: 'LUANTI_WORLD_ENTRY' }); await fs.unlink(path.join(o.worldsRoot, 'linked'));
 await fs.link(path.join(dir, 'map.sqlite'), path.join(o.root, 'hardlink')); await assert.rejects(saves.stageSnapshot(o), { code: 'LUANTI_FILE_TYPE' }); await fs.unlink(path.join(o.root, 'hardlink'));
 await fs.writeFile(path.join(dir, 'map.sqlite'), 'not sqlite'); await assert.rejects(saves.stageSnapshot(o), { code: 'LUANTI_DATABASE_HEADER' });
});
test('hot journal, invalid WAL and oversized world.mt rejected', async t => {
 const o = await fixture(t), dir = await world(o); await fs.writeFile(path.join(dir, 'map.sqlite-journal'), 'unfinished'); await assert.rejects(saves.stageSnapshot(o), { code: 'LUANTI_HOT_JOURNAL' }); await fs.unlink(path.join(dir, 'map.sqlite-journal'));
 await fs.writeFile(path.join(dir, 'map.sqlite-wal'), 'broken'); await assert.rejects(saves.stageSnapshot(o), { code: 'LUANTI_WAL_HEADER' }); await fs.unlink(path.join(dir, 'map.sqlite-wal'));
 await fs.writeFile(path.join(dir, 'world.mt'), Buffer.alloc(65537)); await assert.rejects(saves.stageSnapshot(o), { code: 'LUANTI_METADATA_LIMIT' });
});
test('restore plan preserves current metadata/auth and removes stale sidecars', async t => {
 const o = await fixture(t), dir = await world(o); await saves.stageSnapshot(o);
 await fs.writeFile(path.join(dir, 'world.mt'), metadata + 'pgsql_connection = password=LOCAL\ncreative_mode = true\n'); await fs.writeFile(path.join(dir, 'map.sqlite-shm'), Buffer.alloc(32));
 let applied = false; await saves.withRestorePlan({ ...o, archiveRoot: o.stagingRoot }, plan => { applied = true; assert.equal(plan.writes.length, 3); assert.deepEqual(plan.removals.map(r => r.target), [path.join(dir, 'map.sqlite-shm')]); assert.ok(plan.writes.every(w => !/world.mt|auth|conf/.test(w.target))); }); assert.ok(applied);
 assert.ok((await fs.readFile(path.join(dir, 'world.mt'), 'utf8')).includes('LOCAL'));
});
test('restore rejects backend/game/mod changes, missing worlds and archive credential injection before apply', async t => {
 const o = await fixture(t), dir = await world(o); await saves.stageSnapshot(o); const restore = () => saves.withRestorePlan({ ...o, archiveRoot: o.stagingRoot }, () => assert.fail('must not apply'));
 for (const text of [metadata.replace('gameid = minetest', 'gameid = other'), metadata + 'load_mod_tools = true\n', metadata.replace('backend = sqlite3', 'backend = postgresql')]) { await fs.writeFile(path.join(dir, 'world.mt'), text); await assert.rejects(restore()); }
 await fs.writeFile(path.join(dir, 'world.mt'), metadata); await fs.writeFile(path.join(o.stagingRoot, 'one/auth.sqlite'), 'SECRET'); await assert.rejects(restore(), { code: 'LUANTI_ARCHIVE_PAYLOAD' }); await fs.unlink(path.join(o.stagingRoot, 'one/auth.sqlite'));
 await fs.rename(dir, path.join(o.root, 'saved-world')); await assert.rejects(restore(), { code: 'LUANTI_FRESH_WORLD_METADATA_REQUIRED' });
});
module.exports = { fixture, world, metadata, value };
const { createSaveData } = require('./SaveData');
const { createLuantiSaveData } = require('./luantiSaveDataAdapter');
async function adapterFixture(t) {
 const o = await fixture(t), dir = await world(o); let held = false, checks = 0, failAt = Infinity;
 const service = createSaveData({ snapshotRoot: path.join(o.root, 'snapshots') });
 const adapter = createLuantiSaveData({ saveData: service, scratchRoot: o.root,
  withClosedWorlds: async work => { assert.equal(held, false); held = true; try { return await work(); } finally { held = false; } },
  resolveWorldsRoot: () => o.worldsRoot, validateDependencies: () => held,
  assertCurrent: () => { assert.equal(held, true); if (++checks === failAt) throw new Error('test ownership changed'); } });
 return { ...o, dir, service, adapter, setFailAt: n => { checks = 0; failAt = n; } };
}
test('real SaveData adapter snapshot/restore/safety history contains only sanitized worlds', async t => {
 const o = await adapterFixture(t); await fs.writeFile(path.join(o.dir, 'world.mt'), metadata + 'my_mod.token = SECRET\n');
 const snap = await o.adapter.snapshot('luanti', 'voxelibre', o.worldsRoot); assert.equal(snap.status, 'captured'); assert.equal(snap.files, 4);
 let db = new DatabaseSync(path.join(o.dir, 'map.sqlite')); db.exec("UPDATE progress SET value='newer'"); db.close();
 await fs.writeFile(path.join(o.dir, 'map.sqlite-shm'), Buffer.alloc(32));
 const result = await o.adapter.restore('luanti', 'voxelibre', o.worldsRoot, snap.id); assert.equal(result.status, 'restored'); assert.equal(value(path.join(o.dir, 'map.sqlite')), 'original');
 assert.equal(await fs.readFile(path.join(o.dir, 'auth.sqlite'), 'utf8'), 'SECRET PASSWORD VERIFIER'); assert.ok((await fs.readFile(path.join(o.dir, 'world.mt'), 'utf8')).includes('SECRET'));
 await assert.rejects(fs.stat(path.join(o.dir, 'map.sqlite-shm')), { code: 'ENOENT' }); assert.ok(result.safetySnapshot);
 const safety = path.join(o.service.gameRoot('luanti', 'voxelibre'), result.safetySnapshot, 'one');
 assert.equal(value(path.join(safety, 'map.sqlite')), 'newer'); assert.ok(!(await fs.readFile(path.join(safety, 'world.mt'), 'utf8')).includes('SECRET')); await assert.rejects(fs.stat(path.join(safety, 'auth.sqlite')), { code: 'ENOENT' });
 const undo = await o.adapter.restore('luanti', 'voxelibre', o.worldsRoot, result.safetySnapshot); assert.equal(undo.status, 'restored'); assert.equal(value(path.join(o.dir, 'map.sqlite')), 'newer');
});
test('real pipeline rejects injected archived credentials before live writes', async t => {
 const o = await adapterFixture(t); const snap = await o.adapter.snapshot('luanti', 'official', o.worldsRoot);
 await fs.writeFile(path.join(snap.dir, 'one/auth.sqlite'), 'INJECTED');
 await assert.rejects(o.adapter.restore('luanti', 'official', o.worldsRoot, snap.id), { code: 'LUANTI_ARCHIVE_PAYLOAD' }); assert.equal(value(path.join(o.dir, 'map.sqlite')), 'original'); assert.equal(await fs.readFile(path.join(o.dir, 'auth.sqlite'), 'utf8'), 'SECRET PASSWORD VERIFIER');
});
test('transaction restores originals when ownership check fails after first installation', async t => {
 const o = await fixture(t), dir = await world(o); await saves.stageSnapshot(o);
 const db = new DatabaseSync(path.join(dir, 'map.sqlite')); db.exec("UPDATE progress SET value='keep-me'"); db.close();
 let checks = 0; await assert.rejects(saves.withRestorePlan({ ...o, archiveRoot: o.stagingRoot }, plan => saves.applyRestorePlan(plan, () => { if (++checks === 6) throw new Error('test ownership changed'); })), /ownership changed/);
 assert.equal(value(path.join(dir, 'map.sqlite')), 'keep-me'); assert.equal(value(path.join(dir, 'players.sqlite')), 'original');
});
test('adapter refuses unbound runtime and caller payload override', async t => {
 const o = await adapterFixture(t); await assert.rejects(o.adapter.snapshot('luanti', 'official', o.root), /not bound/); await assert.rejects(o.adapter.snapshot('luanti', 'official', o.worldsRoot, { only: ['auth.sqlite'] }), /owns its payload/);
});
const mapMeta = 'mg_name = v7\nseed = 123456789\nwater_level = 1\nmapgen_limit = 31000\nmg_flags = caves,dungeons,light,decorations,biomes,ores\nchunksize = 5\n[end_of_params]\n';
const envMeta = 'game_time = 42\ntime_of_day = 6000\nlast_clear_objects_time = 0\nlbm_introduction_times_version = 1\nlbm_introduction_times = test:migration~2;\nday_count = 1\nEnvArgsEnd\n';
test('lazy optional mod-storage absence snapshots and restores as absence', async t => {
 const o = await adapterFixture(t); await fs.unlink(path.join(o.dir, 'mod_storage.sqlite'));
 const snap = await o.adapter.snapshot('luanti', 'official', o.worldsRoot); assert.equal(snap.status, 'captured');
 const db = new DatabaseSync(path.join(o.dir, 'mod_storage.sqlite')); db.exec('CREATE TABLE later (value TEXT)'); db.close();
 await o.adapter.restore('luanti', 'official', o.worldsRoot, snap.id); await assert.rejects(fs.stat(path.join(o.dir, 'mod_storage.sqlite')), { code: 'ENOENT' });
});
test('empty unopened worlds and missing roots return no-saves, not telemetry failures', async t => {
 const o = await adapterFixture(t); for (const f of saves.DATABASES) await fs.unlink(path.join(o.dir, f));
 assert.equal((await o.adapter.snapshot('luanti', 'official', o.worldsRoot)).status, 'no-saves');
 await fs.rm(o.worldsRoot, { recursive: true }); assert.equal((await o.adapter.snapshot('luanti', 'official', o.worldsRoot)).status, 'no-saves');
});
test('real SaveData cloud-style restore into missing root validates metadata/dependencies first', async t => {
 const o = await adapterFixture(t); await fs.writeFile(path.join(o.dir, 'map_meta.txt'), mapMeta); await fs.writeFile(path.join(o.dir, 'env_meta.txt'), envMeta);
 await fs.unlink(path.join(o.dir, 'mod_storage.sqlite')); const snap = await o.adapter.snapshot('luanti', 'official', o.worldsRoot);
 await fs.rm(o.worldsRoot, { recursive: true }); const result = await o.adapter.restore('luanti', 'official', o.worldsRoot, snap.id);
 assert.equal(result.status, 'restored'); assert.equal(result.safetySnapshot, null); assert.equal(value(path.join(o.dir, 'map.sqlite')), 'original');
 assert.ok((await fs.readFile(path.join(o.dir, 'map_meta.txt'), 'utf8')).includes('123456789')); await assert.rejects(fs.stat(path.join(o.dir, 'auth.sqlite')), { code: 'ENOENT' }); await assert.rejects(fs.stat(path.join(o.dir, 'mod_storage.sqlite')), { code: 'ENOENT' });
});
test('fresh root remains absent for archive metadata injection or unavailable dependencies', async t => {
 const o = await adapterFixture(t); await fs.writeFile(path.join(o.dir, 'map_meta.txt'), mapMeta); await fs.writeFile(path.join(o.dir, 'env_meta.txt'), envMeta); const snap = await o.adapter.snapshot('luanti', 'official', o.worldsRoot);
 await fs.writeFile(path.join(snap.dir, 'one/map_meta.txt'), mapMeta.replace('[end_of_params]', 'password = SECRET\n[end_of_params]')); await fs.rm(o.worldsRoot, { recursive: true });
 await assert.rejects(o.adapter.restore('luanti', 'official', o.worldsRoot, snap.id), { code: 'LUANTI_WORLD_METADATA' }); await assert.rejects(fs.stat(o.worldsRoot), { code: 'ENOENT' });
});
test('existing world restore rewinds projected environment progress with SQLite', async t => {
 const o = await adapterFixture(t); await fs.writeFile(path.join(o.dir,'map_meta.txt'),mapMeta); await fs.writeFile(path.join(o.dir,'env_meta.txt'),envMeta);
 const snap=await o.adapter.snapshot('luanti','official',o.worldsRoot);
 await fs.writeFile(path.join(o.dir,'env_meta.txt'),envMeta.replace('game_time = 42','game_time = 99'));
 await o.adapter.restore('luanti','official',o.worldsRoot,snap.id);
 assert.match(await fs.readFile(path.join(o.dir,'env_meta.txt'),'utf8'),/game_time = 42/);
 assert.equal(await fs.readFile(path.join(o.dir,'auth.sqlite'),'utf8'),'SECRET PASSWORD VERIFIER');
});
