// Standalone Luanti closed-world projection. No catalog dispatch or lifecycle guessing.
// Caller must bind worldsRoot to the actual installation/runtime and hold launch exclusion
// through withClosedWorlds(work). Restore consumer must apply writes/removals atomically.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { constants } = require('node:fs');
const { TextDecoder } = require('node:util');
const DATABASES = Object.freeze(['map.sqlite', 'players.sqlite', 'mod_storage.sqlite']);
const SUFFIXES = Object.freeze(['', '-wal', '-shm', '-journal']);
const FILES = Object.freeze(DATABASES.flatMap(name => SUFFIXES.map(suffix => name + suffix)));
const BACKENDS = Object.freeze(['backend', 'player_backend', 'mod_storage_backend', 'auth_backend']);
const MAX_METADATA_BYTES = 65536;
const { projectWorldMetadata } = require('./luantiWorldMetadata');
function fail(code) { const e = new Error('Luanti save rejected: ' + code); e.code = 'LUANTI_' + code; throw e; }
function parseMetadata(input, { projected = false, selectedGameId = null } = {}) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (bytes.length > MAX_METADATA_BYTES) fail('METADATA_LIMIT');
  let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { fail('METADATA_ENCODING'); }
  if (text.includes('\0')) fail('METADATA_SYNTAX');
  const keys = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const match = /^\s*([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || keys.has(match[1]) || match[2].includes('"""')) fail('METADATA_SYNTAX');
    keys.set(match[1], match[2]);
  }
  const gameId = keys.get('gameid');
  if (!gameId || !/^[A-Za-z0-9_-]{1,100}$/.test(gameId)) fail('GAME_ID');
  if (selectedGameId !== null && gameId !== selectedGameId) {
    if (projected) fail('ARCHIVE_GAME_ID');
    // Other editions are not this operation's payload/dependency/backend owner.
    // Only bounded metadata was read; never read their DBs or change their files.
    return Object.freeze({ gameId, excluded: true });
  }
  for (const key of BACKENDS) if (keys.get(key) !== 'sqlite3') fail('BACKEND');
  // Even SQLite configurations with an alternate read-only map need another DB.
  if (keys.has('readonly_backend') || keys.has('blocksize')) fail('CUSTOM_WORLD');
  const selected = new Map([['gameid', gameId], ...BACKENDS.map(key => [key, 'sqlite3'])]);
  const enabledMods = [];
  for (const [key, value] of keys) {
    if (/^load_mod_/.test(key)) {
      if (!/^load_mod_[a-z0-9_]+$/.test(key) || !['true', 'false'].includes(value)) fail('CUSTOM_MOD_PATH');
      selected.set(key, value);
      if (value === 'true') enabledMods.push(key.slice(9));
    } else if (/_backend$/.test(key) && !BACKENDS.includes(key)) fail('BACKEND');
    if (projected && !selected.has(key)) fail('ARCHIVE_METADATA');
  }
  const canonical = [...selected].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k} = ${v}\n`).join('');
  if (projected && text !== canonical) fail('ARCHIVE_METADATA');
  return Object.freeze({ gameId, enabledMods: Object.freeze(enabledMods.sort()), canonical });
}
async function statOrNull(file) { try { return await fs.lstat(file, { bigint: true }); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
async function safeDirectory(dir) {
  if (!path.isAbsolute(dir)) fail('ROOT');
  // Check ancestors as well as root; a linked root's parent must not bypass the check.
  let cursor = path.resolve(dir);
  while (true) {
    const stat = await statOrNull(cursor);
    if (!stat || !stat.isDirectory() || stat.isSymbolicLink()) fail('DIRECTORY');
    const next = path.dirname(cursor); if (next === cursor) break; cursor = next;
  }
}
function signature(stat) { return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':'); }
async function readChecked(file, { limit = Infinity, capture = false, prefixBytes = 0 } = {}) {
  const before = await statOrNull(file);
  if (!before) return null;
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n) fail('FILE_TYPE');
  if (before.size > BigInt(Number.MAX_SAFE_INTEGER) || Number(before.size) > limit) fail('METADATA_LIMIT');
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const opened = await handle.stat({ bigint: true });
    if (signature(opened) !== signature(before) || !opened.isFile() || opened.nlink !== 1n) fail('CHANGED');
    const hash = crypto.createHash('sha256'), chunks = [], prefix = Buffer.alloc(prefixBytes);
    const chunk = Buffer.alloc(65536); let total = 0, prefixLength = 0;
    while (true) {
      const { bytesRead } = await handle.read(chunk, 0, Math.min(chunk.length, Number(before.size) - total + 1), total);
      if (!bytesRead) break;
      total += bytesRead;
      if (total > Number(before.size) || total > limit) fail('CHANGED');
      hash.update(chunk.subarray(0, bytesRead));
      if (capture) chunks.push(Buffer.from(chunk.subarray(0, bytesRead)));
      if (prefixLength < prefixBytes) prefixLength += chunk.copy(prefix, prefixLength, 0, Math.min(bytesRead, prefixBytes - prefixLength));
    }
    const afterHandle = await handle.stat({ bigint: true }), afterPath = await statOrNull(file);
    if (!afterPath || afterPath.isSymbolicLink() || signature(afterHandle) !== signature(before) ||
        signature(afterPath) !== signature(before) || total !== Number(before.size)) fail('CHANGED');
    return { signature: signature(before), sha256: hash.digest('hex'), size: total,
      ...(capture ? { bytes: Buffer.concat(chunks) } : {}), ...(prefixBytes ? { prefix: prefix.subarray(0, prefixLength) } : {}) };
  } finally { await handle.close(); }
}
async function fileRecord(file, options = {}) {
  return readChecked(file, options.metadata ? { limit: MAX_METADATA_BYTES, capture: true } : {});
}
async function copyChecked(source, target, expected) {
  const before = await statOrNull(source);
  if (!before || before.isSymbolicLink() || !before.isFile() || before.nlink !== 1n || signature(before) !== expected.signature) fail('CHANGED');
  const input = await fs.open(source, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  let output;
  try {
    if (signature(await input.stat({ bigint: true })) !== expected.signature) fail('CHANGED');
    output = await fs.open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0), 0o600);
    const hash = crypto.createHash('sha256'), chunk = Buffer.alloc(65536); let total = 0;
    while (true) {
      const { bytesRead } = await input.read(chunk, 0, Math.min(chunk.length, expected.size - total + 1), total);
      if (!bytesRead) break;
      if (total + bytesRead > expected.size) fail('CHANGED');
      hash.update(chunk.subarray(0, bytesRead));
      let written = 0;
      while (written < bytesRead) { const result = await output.write(chunk, written, bytesRead - written, total + written); if (!result.bytesWritten) fail('WRITE'); written += result.bytesWritten; }
      total += bytesRead;
    }
    const after = await statOrNull(source);
    if (!after || after.isSymbolicLink() || signature(after) !== expected.signature ||
        signature(await input.stat({ bigint: true })) !== expected.signature || total !== expected.size || hash.digest('hex') !== expected.sha256) fail('CHANGED');
    await output.sync();
  } finally { await input.close(); if (output) await output.close(); }
}
function validWorldName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 120 &&
    !/[\\/:*?"<>|\x00-\x1f]/.test(name) && !/[. ]$/.test(name) && name !== '.' && name !== '..' &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}
async function inventory(root, { archive = false, validateDependencies, allowMissing = false, selectedGameId = null } = {}) {
  if (allowMissing && !await statOrNull(root)) { await safeDirectory(path.dirname(root)); return []; }
  await safeDirectory(root);
  const entries = await fs.readdir(root, { withFileTypes: true });
  const worlds = [], seen = new Set();
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isSymbolicLink()) fail('WORLD_ENTRY');
    if (!entry.isDirectory()) { if (!entry.isFile()) fail('WORLD_ENTRY'); continue; } // harmless root files are never copied
    if (!validWorldName(entry.name) || seen.has(entry.name.toLowerCase())) fail('WORLD_ENTRY');
    seen.add(entry.name.toLowerCase());
    if (worlds.length >= 1000) fail('WORLD_LIMIT');
    const dir = path.join(root, entry.name);
    await safeDirectory(dir);
    const metadataFile = path.join(dir, 'world.mt'), metadataRecord = await fileRecord(metadataFile, { metadata: true });
    if (!metadataRecord) fail('MISSING_METADATA');
    const raw = metadataRecord.bytes;
    delete metadataRecord.bytes;
    const metadata = parseMetadata(raw, { projected: archive, selectedGameId });
    if (metadata.excluded) continue;
    if (validateDependencies && await validateDependencies({ gameId: metadata.gameId, enabledMods: [...metadata.enabledMods] }) !== true) fail('DEPENDENCIES');
    const files = {};
    for (const name of FILES) {
      const record = await readChecked(path.join(dir, name), { prefixBytes: 32 });
      if (!record) continue;
      if (name.endsWith('-journal') && record.size !== 0) fail('HOT_JOURNAL');
      if (DATABASES.includes(name)) {
        if (record.size < 100 || !record.prefix.subarray(0, 16).equals(Buffer.from('SQLite format 3\0'))) fail('DATABASE_HEADER');
        const encodedPage = record.prefix.readUInt16BE(16), page = encodedPage === 1 ? 65536 : encodedPage;
        if (page < 512 || page > 65536 || (page & (page - 1)) || record.size < page || record.size % page) fail('DATABASE_HEADER');
      }
      if (name.endsWith('-wal') && record.size) {
        if (record.prefix.length < 32 || ![0x377f0682, 0x377f0683].includes(record.prefix.readUInt32BE(0))) fail('WAL_HEADER');
        const page = record.prefix.readUInt32BE(8);
        if (page < 512 || page > 65536 || (page & (page - 1)) || (record.size - 32) % (page + 24)) fail('WAL_HEADER');
      }
      delete record.prefix;
      files[name] = record;
    }
    for (const db of DATABASES) if (!files[db] && SUFFIXES.slice(1).some(suffix => files[db + suffix])) fail('ORPHAN_SIDECAR');
    // Snapshot never emits empty worlds. A metadata-only archive is corruption,
    // not an instruction to remove every current database.
    if (archive && !DATABASES.some(db => files[db])) fail('ARCHIVE_EMPTY_WORLD');
    const extraMetadata = {};
    for (const [name, kind] of [['map_meta.txt', 'map'], ['env_meta.txt', 'env']]) {
      const record = await fileRecord(path.join(dir, name), { metadata: true });
      if (!record) continue;
      const canonical = projectWorldMetadata(record.bytes, kind);
      if (archive && record.bytes.toString('utf8') !== canonical) fail('ARCHIVE_METADATA');
      delete record.bytes;
      extraMetadata[name] = { canonical, record };
    }
    if (archive) {
      const names = await fs.readdir(dir);
      if (names.some(name => name !== 'world.mt' && !Object.hasOwn(files, name) && !Object.hasOwn(extraMetadata, name))) fail('ARCHIVE_PAYLOAD');
    }
    worlds.push({ name: entry.name, metadata, metadataRecord, files, extraMetadata });
  }
  return worlds;
}
function comparable(worlds) { return JSON.stringify(worlds); }
function requireCallbacks(options) {
  if (typeof options.withClosedWorlds !== 'function' || typeof options.validateDependencies !== 'function') fail('LIFECYCLE_CONTRACT');
  if (options.selectedGameId != null && (typeof options.selectedGameId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(options.selectedGameId))) fail('GAME_ID');
}
function disjoint(a, b) {
  const inside = (x, y) => { const rel = path.relative(path.resolve(x), path.resolve(y)); return !rel || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)); };
  if (inside(a, b) || inside(b, a)) fail('OVERLAPPING_ROOTS');
}
async function stageSnapshot(options) {
  requireCallbacks(options);
  const { worldsRoot, stagingRoot, withClosedWorlds, validateDependencies, selectedGameId = null } = options;
  if (!path.isAbsolute(worldsRoot) || !path.isAbsolute(stagingRoot)) fail('ROOT');
  disjoint(worldsRoot, stagingRoot);
  return withClosedWorlds(async () => {
    // Complete all-world validation before creating even the staging root.
    const before = await inventory(worldsRoot, { validateDependencies, allowMissing: true, selectedGameId });
    await safeDirectory(path.dirname(stagingRoot));
    await fs.mkdir(stagingRoot); // caller-owned fresh path; existing destinations are refused
    for (const world of before) {
      if (!Object.keys(world.files).length) continue; // unopened lazy SQLite world: no progression yet
      const target = path.join(stagingRoot, world.name);
      await fs.mkdir(target);
      await fs.writeFile(path.join(target, 'world.mt'), world.metadata.canonical, { flag: 'wx', mode: 0o600 });
      for (const [name, metadata] of Object.entries(world.extraMetadata)) await fs.writeFile(path.join(target, name), metadata.canonical, { flag: 'wx', mode: 0o600 });
      for (const [name, record] of Object.entries(world.files)) {
        await copyChecked(path.join(worldsRoot, world.name, name), path.join(target, name), record);
        if ((await fileRecord(path.join(target, name))).sha256 !== record.sha256) fail('CHANGED');
      }
    }
    if (comparable(before) !== comparable(await inventory(worldsRoot, { allowMissing: true, selectedGameId }))) fail('CHANGED');
    // Failure leaves an unpublished staging folder for the caller's normal cleanup.
    return { version: 1, worlds: before.filter(w => Object.keys(w.files).length).map(w => ({ name: w.name, gameId: w.metadata.gameId })), stagingRoot };
  });
}
async function withRestorePlan(options, apply) {
  requireCallbacks(options);
  if (typeof apply !== 'function') fail('RESTORE_CONTRACT');
  const { archiveRoot, worldsRoot, withClosedWorlds, validateDependencies, selectedGameId = null } = options;
  if (!path.isAbsolute(archiveRoot) || !path.isAbsolute(worldsRoot)) fail('ROOT');
  disjoint(archiveRoot, worldsRoot);
  return withClosedWorlds(async () => {
    const saved = await inventory(archiveRoot, { archive: true, validateDependencies, selectedGameId });
    // Validate ALL current worlds before any mutation, not only the first restored one.
    const current = await inventory(worldsRoot, { validateDependencies, allowMissing: true, selectedGameId });
    const writes = [], removals = [], newWorlds = [];
    for (const world of saved) {
      const target = current.find(w => w.name === world.name);
      if (!target) {
        if (!world.extraMetadata['map_meta.txt'] || !world.extraMetadata['env_meta.txt']) fail('FRESH_WORLD_METADATA_REQUIRED');
        if (current.some(w => w.name.toLowerCase() === world.name.toLowerCase())) fail('WORLD_ENTRY');
        newWorlds.push(Object.freeze({ name: world.name, sourceRoot: path.join(archiveRoot, world.name), metadata: world.metadata.canonical, extraMetadata: world.extraMetadata, files: world.files }));
        continue;
      }
      if (target.extraMetadata['map_meta.txt']?.canonical !== world.extraMetadata['map_meta.txt']?.canonical) fail('RESTORE_GENERATION_MISMATCH');
      if (target.metadata.canonical !== world.metadata.canonical) fail('RESTORE_METADATA_MISMATCH');
      for (const name of Object.keys(world.files)) writes.push(Object.freeze({ source: path.join(archiveRoot, world.name, name), target: path.join(worldsRoot, world.name, name), sha256: world.files[name].sha256, sourceRecord: Object.freeze({ ...world.files[name] }), targetRecord: target.files[name] ? Object.freeze({ ...target.files[name] }) : null }));
      // Environment time belongs to the restored world state. The archive is
      // canonical projected metadata; current private settings remain untouched.
      const env = world.extraMetadata['env_meta.txt'];
      if (env) writes.push(Object.freeze({ source: path.join(archiveRoot, world.name, 'env_meta.txt'), target: path.join(worldsRoot, world.name, 'env_meta.txt'), sourceRecord: env.record, targetRecord: target.extraMetadata['env_meta.txt']?.record || null }));
      // Stale WAL/SHM/journal files must be removed transactionally with replacing DBs.
      for (const name of Object.keys(target.files)) if (!world.files[name]) removals.push(Object.freeze({ target: path.join(worldsRoot, world.name, name), targetRecord: Object.freeze({ ...target.files[name] }) }));
    }
    if (comparable(saved) !== comparable(await inventory(archiveRoot, { archive: true, selectedGameId })) || comparable(current) !== comparable(await inventory(worldsRoot, { allowMissing: true, selectedGameId }))) fail('CHANGED');
    // Never write world.mt, auth DBs or other settings. Hold exclusion through apply.
    return apply(Object.freeze({ writes: Object.freeze(writes), removals: Object.freeze(removals), newWorlds: Object.freeze(newWorlds), preservesMetadata: true, worldsRoot }));
  });
}
async function applyRestorePlan(plan, assertCurrent) {
  if (typeof assertCurrent !== 'function') fail('RESTORE_CONTRACT');
  const existed = !!await statOrNull(plan.worldsRoot);
  if (existed) await safeDirectory(plan.worldsRoot);
  const parent = path.dirname(plan.worldsRoot);
  await safeDirectory(parent);
  const transaction = await fs.mkdtemp(path.join(parent, '.playbound-luanti-restore-'));
  const moves = [], installed = [], newDirectories = []; let preserveBackup = false, createdRoot = false;
  try {
    const actions = [...plan.writes, ...plan.removals];
    for (const action of actions) {
      if ((!FILES.includes(path.basename(action.target)) && path.basename(action.target) !== 'env_meta.txt') || path.dirname(path.dirname(action.target)) !== plan.worldsRoot) fail('RESTORE_TARGET');
      await safeDirectory(path.dirname(action.target));
      const current = await fileRecord(action.target);
      if (JSON.stringify(current) !== JSON.stringify(action.targetRecord)) fail('CHANGED');
    }
    for (let i = 0; i < plan.writes.length; i++) {
      const write = plan.writes[i];
      await copyChecked(write.source, path.join(transaction, 'new-' + i), write.sourceRecord);
    }
    for (let i = 0; i < plan.newWorlds.length; i++) {
      const world = plan.newWorlds[i];
      if (!validWorldName(world.name) || await statOrNull(path.join(plan.worldsRoot, world.name))) fail('RESTORE_TARGET');
      const staged = path.join(transaction, 'world-' + i); await fs.mkdir(staged);
      await fs.writeFile(path.join(staged, 'world.mt'), world.metadata, { flag: 'wx', mode: 0o600 });
      for (const [name, data] of Object.entries(world.extraMetadata)) await fs.writeFile(path.join(staged, name), data.canonical, { flag: 'wx', mode: 0o600 });
      for (const [name, record] of Object.entries(world.files)) await copyChecked(path.join(world.sourceRoot, name), path.join(staged, name), record);
    }
    assertCurrent();
    // Recheck all originals after staging and before the first rename.
    for (const action of actions) if (JSON.stringify(await fileRecord(action.target)) !== JSON.stringify(action.targetRecord)) fail('CHANGED');
    if (!existed) { await fs.mkdir(plan.worldsRoot); createdRoot = true; }
    for (let i = 0; i < plan.newWorlds.length; i++) {
      assertCurrent(); const target = path.join(plan.worldsRoot, plan.newWorlds[i].name);
      if (await statOrNull(target)) fail('CHANGED');
      await fs.rename(path.join(transaction, 'world-' + i), target); newDirectories.push(target);
    }
    for (let i = 0; i < actions.length; i++) {
      assertCurrent();
      if (actions[i].targetRecord) {
        const backup = path.join(transaction, 'old-' + i);
        await fs.rename(actions[i].target, backup); moves.push({ target: actions[i].target, backup });
      }
    }
    for (let i = 0; i < plan.writes.length; i++) {
      assertCurrent();
      await fs.rename(path.join(transaction, 'new-' + i), plan.writes[i].target);
      installed.push(plan.writes[i].target);
    }
    assertCurrent();
    return { status: 'restored', files: installed.length + plan.newWorlds.reduce((n,w) => n + Object.keys(w.files).length + Object.keys(w.extraMetadata).length + 1, 0) };
  } catch (error) {
    try {
      for (const target of newDirectories.reverse()) await fs.rm(target, { recursive: true });
      for (const target of installed.reverse()) await fs.unlink(target);
      for (const move of moves.reverse()) await fs.rename(move.backup, move.target);
      if (createdRoot) await fs.rmdir(plan.worldsRoot);
    } catch {
      preserveBackup = true;
      const failure = new Error('Luanti restore rollback incomplete; recovery files retained');
      failure.code = 'LUANTI_ROLLBACK'; failure.recoveryDirectory = transaction; throw failure;
    }
    throw error;
  } finally {
    if (!preserveBackup) await fs.rm(transaction, { recursive: true, force: true });
  }
}
module.exports = { applyRestorePlan, parseMetadata, stageSnapshot, withRestorePlan, DATABASES, FILES, MAX_METADATA_BYTES };
