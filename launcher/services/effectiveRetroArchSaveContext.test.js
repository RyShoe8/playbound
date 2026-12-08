const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const syncFs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { resolveEffectiveRetroArchSaveContext: resolve, parseRetroArchSaveConfig, MAX_CONFIG_BYTES } = require('./effectiveRetroArchSaveContext');
const { createSaveData } = require('./SaveData');
const { prepareRetroArchLaunch } = require('./retroArchLaunchConfig');

async function fixture(t, core = 'gambatte', romName = 'Deadeus.gb') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-effective-ra-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    await fs.rm(root, { recursive: true, force: true });
  });
  const runtime = path.join(root, 'runtime'), games = path.join(root, 'games');
  const library = core === 'gambatte' ? 'Gambatte' : 'FinalBurn Neo';
  const input = { core, coreLibraryName: library, runtimeVersion: '1.19.1',
    runtimeBinary: path.join(runtime, process.platform === 'win32' ? 'retroarch.exe' : 'retroarch'),
    corePath: path.join(runtime, 'cores', core + '_libretro.' + (process.platform === 'win32' ? 'dll' : 'so')),
    romPath: path.join(games, romName) };
  if (core === 'fbneo') input.driverName = path.parse(romName).name;
  const config = path.join(runtime, 'retroarch.cfg'), append = path.join(root, 'launch.cfg');
  const configRoot = path.join(runtime, 'config');
  for (const dir of [games, path.dirname(input.corePath), path.join(runtime, 'saves'), path.join(configRoot, library)]) await fs.mkdir(dir, { recursive: true });
  for (const file of [input.runtimeBinary, input.corePath, input.romPath]) await fs.writeFile(file, 'synthetic fixture, not executable/ROM data');
  const lines = ['savefile_directory = ":/saves"', 'rgui_config_directory = "default"',
    'auto_overrides_enable = "true"', 'sort_savefiles_enable = "true"',
    'sort_savefiles_by_content_enable = "false"', 'savefiles_in_content_dir = "false"',
    'cheevos_token = "DO-NOT-RETURN"'];
  await fs.writeFile(config, lines.join('\n'));
  await fs.writeFile(append, `rgui_config_directory = "${configRoot}"\n`);
  input.args = ['--config', config, '--appendconfig', append, '-L', input.corePath, input.romPath, '-f'];
  return { root, runtime, games, config, append, configRoot, input, lines, library };
}

test('actual Gambatte content resolves portable sorted SRAM; exact filtered SaveData round trip', async t => {
  const f = await fixture(t, 'gambatte', 'My licensed game.gbc');
  assert.equal((await resolve(f.input)).reason, 'SAVE_DIRECTORY_NOT_READY');
  const result = await resolve(f.input, { createDirectories: true });
  assert.equal(result.ok, true);
  assert.equal(result.directory, path.join(f.runtime, 'saves', 'Gambatte'));
  assert.deepEqual(result.files, ['My licensed game.srm']);
  assert.doesNotMatch(JSON.stringify(result), /DO-NOT-RETURN/);
  await fs.writeFile(path.join(result.directory, result.files[0]), 'old battery');
  await fs.writeFile(path.join(result.directory, 'Other game.srm'), 'other player progress');
  await fs.writeFile(path.join(result.directory, 'My licensed game.state'), 'excluded state');
  const sd = createSaveData({ snapshotRoot: path.join(f.root, 'snapshots') });
  const filter = { directory: result.directory, files: result.files };
  const snap = await sd.snapshot('synthetic', 'official', result.directory, { filter });
  assert.equal(snap.files, 1);
  await fs.writeFile(path.join(result.directory, result.files[0]), 'new battery');
  await sd.restore('synthetic', 'official', result.directory, snap.id, { filter });
  assert.equal(await fs.readFile(path.join(result.directory, result.files[0]), 'utf8'), 'old battery');
  assert.equal(await fs.readFile(path.join(result.directory, 'Other game.srm'), 'utf8'), 'other player progress');
});

for (const driver of ['bstars2', 'socbrawl']) test(`${driver}: FBNeo host NVRAM uses sorted core root plus fbneo, never shared cards`, async t => {
  const f = await fixture(t, 'fbneo', driver + '.zip');
  f.input.args.push('-H');
  const result = await resolve(f.input, { createDirectories: true });
  assert.equal(result.ok, true);
  assert.equal(result.directory, path.join(f.runtime, 'saves', 'FinalBurn Neo', 'fbneo'));
  assert.deepEqual(result.files, [driver + '.fs', driver + '.memcard']);
  for (const file of result.files) await fs.writeFile(path.join(result.directory, file), 'old');
  await fs.writeFile(path.join(result.directory, 'shared.memcard'), 'do not copy');
  await fs.writeFile(path.join(result.directory, 'other.fs'), 'do not copy');
  const sd = createSaveData({ snapshotRoot: path.join(f.root, 'snapshots') });
  const filter = { directory: result.directory, files: result.files };
  const snap = await sd.snapshot(driver, 'official', result.directory, { filter });
  assert.equal(snap.files, 2);
  for (const file of result.files) await fs.writeFile(path.join(result.directory, file), 'new');
  await sd.restore(driver, 'official', result.directory, snap.id, { filter });
  assert.equal(await fs.readFile(path.join(result.directory, driver + '.fs'), 'utf8'), 'old');
  assert.equal(await fs.readFile(path.join(result.directory, 'shared.memcard'), 'utf8'), 'do not copy');
});

test('local context invalidates when the actual core artifact changes', async t => {
  const f = await fixture(t);
  const before = await resolve(f.input, { createDirectories: true });
  await fs.appendFile(f.input.corePath, ' replacement core');
  const after = await resolve(f.input);
  assert.equal(before.ok, true);
  assert.equal(after.ok, true);
  assert.notEqual(before.fingerprint, after.fingerprint);
});

test('base, append, core, content-directory, content overrides apply in source order', async t => {
  const f = await fixture(t);
  const roots = [];
  for (let i = 0; i < 5; i++) { roots.push(path.join(f.root, 'root' + i)); await fs.mkdir(roots[i]); }
  await fs.appendFile(f.append, `savefile_directory = "${roots[0]}"\n`);
  const second = path.join(f.root, 'second.cfg');
  await fs.writeFile(second, `savefile_directory = "${roots[1]}"\n`);
  f.input.args[3] += '|' + second;
  for (const [name, dir] of [['Gambatte', roots[2]], ['games', roots[3]], ['Deadeus', roots[4]]]) {
    await fs.writeFile(path.join(f.configRoot, 'Gambatte', name + '.cfg'), `savefile_directory = "${dir}"\n`);
  }
  const first = await resolve(f.input, { createDirectories: true });
  assert.equal(first.directory, path.join(roots[4], 'Gambatte'));
  await fs.writeFile(path.join(f.configRoot, 'Gambatte', 'Deadeus.cfg'), 'sort_savefiles_enable = "false"\n');
  const changed = await resolve(f.input, { createDirectories: true });
  assert.equal(changed.directory, roots[3]);
  assert.notEqual(changed.fingerprint, first.fingerprint);
});

test('content-directory sorting precedes core sorting, including save-in-content mode', async t => {
  const f = await fixture(t);
  await fs.appendFile(f.append, 'sort_savefiles_by_content_enable = "true"\nsavefiles_in_content_dir = "true"\n');
  const result = await resolve(f.input, { createDirectories: true });
  assert.equal(result.directory, path.join(f.games, 'games', 'Gambatte'));
});

test('disabled overrides are not read and an absent override appearing invalidates fingerprint', async t => {
  const f = await fixture(t);
  await fs.appendFile(f.append, 'auto_overrides_enable = "false"\n');
  const file = path.join(f.configRoot, 'Gambatte', 'Deadeus.cfg');
  await fs.writeFile(file, '#include "secret.cfg"');
  assert.equal((await resolve(f.input, { createDirectories: true })).ok, true);
  await fs.writeFile(f.append, `rgui_config_directory = "${f.configRoot}"\n`);
  await fs.unlink(file);
  const before = await resolve(f.input);
  await fs.writeFile(file, 'sort_savefiles_enable = "false"\n');
  const after = await resolve(f.input);
  assert.equal(after.ok, true);
  assert.notEqual(before.fingerprint, after.fingerprint);
});

test('malformed configs, includes, duplicate keys, invalid booleans and relative/default roots fail closed', async t => {
  const f = await fixture(t);
  const baseAppend = `rgui_config_directory = "${f.configRoot}"\n`;
  for (const bad of ['#include "other.cfg"', 'x = "a"; run', 'x = "a"\nx = "b"',
    'sort_savefiles_enable = "yes"', 'savefile_directory = "../saves"', 'savefile_directory = "default"',
    'savefile_directory = ":/../private"', 'savefile_directory = "missing"', 'x = "unterminated']) {
    await fs.writeFile(f.append, baseAppend + bad);
    assert.equal((await resolve(f.input, { createDirectories: true })).ok, false, bad);
  }
  await fs.writeFile(f.append, Buffer.from([0xff, 0xfe]));
  assert.equal((await resolve(f.input)).reason, 'INVALID_CONFIG_ENCODING');
  await fs.writeFile(f.append, 'x'.repeat(MAX_CONFIG_BYTES + 1));
  assert.equal((await resolve(f.input)).reason, 'CONFIG_TOO_LARGE');
});

test('missing explicit config, runtime/core mismatch, changed content and unsupported CLI cannot select saves', async t => {
  const f = await fixture(t);
  for (const change of [{ runtimeVersion: '1.20.0' }, { coreLibraryName: 'Unknown' },
    { args: f.input.args.slice(2) }, { args: [...f.input.args, '-C', 'host'] },
    { args: [...f.input.args, '--save', path.join(f.root, 'override.srm')] },
    { args: [...f.input.args, '--subsystem', 'special'] }, { args: [...f.input.args, f.input.romPath] },
    { romPath: f.input.corePath }]) {
    assert.equal((await resolve({ ...f.input, ...change })).ok, false);
  }
});

test('FBNeo requires a canonical driver identity from the launch descriptor, not catalog slug guessing', async t => {
  const f = await fixture(t, 'fbneo', 'bstars2.zip');
  for (const driverName of [undefined, 'baseball-stars-2', '../bstars2', 'bstars', 'socbrawl']) {
    assert.equal((await resolve({ ...f.input, driverName })).reason, 'DRIVER_IDENTITY_REQUIRED');
  }
});

test('links in configs, overrides, save ancestors and per-ROM files are never followed', async t => {
  const f = await fixture(t);
  const result = await resolve(f.input, { createDirectories: true });
  const outside = path.join(f.root, 'outside'); await fs.mkdir(outside);
  const configLink = path.join(f.root, 'config-link');
  await fs.symlink(outside, configLink, process.platform === 'win32' ? 'junction' : 'dir');
  await fs.writeFile(f.append, `rgui_config_directory = "${configLink}"\n`);
  assert.equal((await resolve(f.input)).reason, 'SYMLINK_PATH');
  await fs.writeFile(f.append, `rgui_config_directory = "${f.configRoot}"\n`);
  await fs.rmdir(result.directory);
  await fs.symlink(outside, result.directory, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal((await resolve(f.input, { createDirectories: true })).reason, 'SYMLINK_PATH');
});

test('missing configured root is blocked rather than following RetroArch fallback or creating a guessed base', async t => {
  const f = await fixture(t);
  await fs.appendFile(f.append, `savefile_directory = "${path.join(f.root, 'not-configured-on-disk')}"\n`);
  assert.equal((await resolve(f.input, { createDirectories: true })).ok, false);
});

test('config parser treats backslashes literally and never retains unrelated credential values', () => {
  const parsed = parseRetroArchSaveConfig('savefile_directory = ":\\saves" # literal\ncheevos_token = "secret"\n');
  assert.equal(parsed.savefile_directory, ':\\saves');
  assert.equal(parsed.cheevos_token, undefined);
});

for (const mutation of ['rewrite', 'truncate', 'replace']) test(`config ${mutation} during bounded read fails closed and closes descriptor`, async t => {
  const f = await fixture(t);
  const original = await fs.readFile(f.config);
  const open = fs.open.bind(fs);
  const lstat = fs.lstat.bind(fs);
  let replacementStat;
  // Windows may deny renaming an open file. Model the pathname lookup after
  // replacement with metadata of a real separate file, retaining the old fd.
  t.mock.method(fs, 'lstat', (file, ...args) => file === f.config && replacementStat
    ? Promise.resolve(replacementStat) : lstat(file, ...args));
  let mutated = false, closed = false;
  t.mock.method(fs, 'open', async (file, ...args) => {
    const handle = await open(file, ...args);
    if (file !== f.config) return handle;
    return {
      stat: () => handle.stat(),
      close: async () => { await handle.close(); closed = true; },
      read: async (...readArgs) => {
        const result = await handle.read(...readArgs);
        if (!mutated && result.bytesRead) {
          mutated = true;
          if (mutation === 'replace') {
            // Same size and mtime: only file identity/ctime exposes replacement.
            const stat = await fs.stat(file);
            const replacement = file + '.replacement';
            await fs.writeFile(replacement, original);
            await fs.utimes(replacement, stat.atime, stat.mtime);
            replacementStat = await lstat(replacement);
          } else {
            await fs.writeFile(file, mutation === 'truncate' ? '' : original.toString().replace('DO-NOT-RETURN', 'DO-NOT-EXPOSE'));
            const future = new Date(Date.now() + 5000);
            await fs.utimes(file, future, future);
          }
        }
        return result;
      },
    };
  });
  assert.deepEqual(await resolve(f.input), { ok: false, reason: 'CONFIG_CHANGED' });
  assert.equal(mutated, true);
  assert.equal(closed, true);
});

test('observed managed base values plus real launch generator resolve only with explicit base binding', async t => {
  const f = await fixture(t);
  // Six allowlisted values observed in the installed managed Windows config;
  // no tokens or full personal config are copied into this fixture.
  const lines = ['auto_overrides_enable = "true"', 'rgui_config_directory = "default"',
    'savefile_directory = ":\\saves"', 'savefiles_in_content_dir = "false"',
    'sort_savefiles_by_content_enable = "false"', 'sort_savefiles_enable = "true"'];
  await fs.writeFile(f.config, lines.join('\n'));
  const append = await prepareRetroArchLaunch({ root: f.root, binary: f.input.runtimeBinary, core: f.input.core });
  // Current main.js argv: launcher generates an append file, NOT a base file.
  const args = ['--appendconfig', append, '-L', f.input.corePath, f.input.romPath, '-f'];
  assert.equal((await resolve({ ...f.input, args })).reason, 'EXPLICIT_CONFIG_REQUIRED');
  const bound = { ...f.input, args: ['--config', f.config, ...args] };
  const result = await resolve(bound, { createDirectories: true });
  assert.equal(result.ok, true);
  assert.equal(result.directory, path.join(f.runtime, 'saves', 'Gambatte'));
  for (const key of ['auto_overrides_enable', 'savefiles_in_content_dir', 'sort_savefiles_by_content_enable', 'sort_savefiles_enable']) {
    await fs.writeFile(f.config, lines.filter(line => !line.startsWith(key + ' ')).join('\n'));
    assert.equal((await resolve(bound)).reason, 'EXPLICIT_BOOLEAN_REQUIRED', key);
  }
});

test('assertCurrent is synchronous and detects config changes, new overrides and core replacement', async t => {
  const f = await fixture(t);
  let result = await resolve(f.input, { createDirectories: true });
  assert.equal(result.assertCurrent(), undefined);
  await fs.appendFile(f.config, '\n# rewritten by runtime\n');
  assert.throws(() => result.assertCurrent(), /CONTEXT_CHANGED/);
  result = await resolve(f.input);
  const override = path.join(f.configRoot, 'Gambatte', 'Deadeus.cfg');
  await fs.writeFile(override, 'sort_savefiles_enable = "true"\n');
  assert.throws(() => result.assertCurrent(), /CONTEXT_CHANGED/);
  result = await resolve(f.input);
  await fs.appendFile(f.input.corePath, ' changed core');
  assert.throws(() => result.assertCurrent(), /CONTEXT_CHANGED/);
});

test('real synchronous ownership boundary rejects stale context before SaveData snapshot', async t => {
  const f = await fixture(t);
  const result = await resolve(f.input, { createDirectories: true });
  const sd = createSaveData({ snapshotRoot: path.join(f.root, 'snapshots') });
  await fs.writeFile(path.join(result.directory, result.files[0]), 'battery');
  const options = { filter: { directory: result.directory, files: result.files }, assertCurrent: result.assertCurrent };
  const snap = await sd.snapshot('fixture', 'official', result.directory, options);
  assert.equal(snap.files, 1);
  await fs.unlink(f.append);
  await assert.rejects(sd.snapshot('fixture', 'official', result.directory, options), /CONTEXT_CHANGED/);
  await assert.rejects(sd.restore('fixture', 'official', result.directory, snap.id, options), /CONTEXT_CHANGED/);
});

test('synchronous revalidation closes fd when config changes during read', async t => {
  const f = await fixture(t);
  const result = await resolve(f.input, { createDirectories: true });
  const read = syncFs.readSync.bind(syncFs), open = syncFs.openSync.bind(syncFs), close = syncFs.closeSync.bind(syncFs);
  let configFd, closed = false, changed = false;
  t.mock.method(syncFs, 'openSync', (file, ...args) => {
    const fd = open(file, ...args);
    if (file === f.config) configFd = fd;
    return fd;
  });
  t.mock.method(syncFs, 'closeSync', fd => { if (fd === configFd) closed = true; return close(fd); });
  t.mock.method(syncFs, 'readSync', (fd, ...args) => {
    const count = read(fd, ...args);
    if (fd === configFd && !changed) {
      changed = true;
      syncFs.truncateSync(f.config, 0);
    }
    return count;
  });
  assert.throws(() => result.assertCurrent(), /CONTEXT_CHANGED/);
  assert.equal(closed, true);
});
