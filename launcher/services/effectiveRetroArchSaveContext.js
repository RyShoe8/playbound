const fs = require('node:fs/promises');
const syncFs = require('node:fs');
const { constants } = syncFs;
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_CONFIG_BYTES = 1024 * 1024;
const KEYS = new Set(['savefile_directory', 'rgui_config_directory', 'auto_overrides_enable',
  'sort_savefiles_enable', 'sort_savefiles_by_content_enable', 'savefiles_in_content_dir']);
const CORES = Object.freeze({ gambatte: { name: 'Gambatte', extensions: ['.gb', '.gbc'] },
  snes9x: { name: 'Snes9x', extensions: ['.sfc', '.smc'] },
  fbneo: { name: 'FinalBurn Neo', extensions: ['.zip'] } });
class ContextError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = code => { throw new ContextError(code); };
const same = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
const unchanged = (a, b) => b.isFile() && a.dev === b.dev && a.ino === b.ino &&
  a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
function absolute(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || /[\0\r\n|#]/.test(value) ||
      value.split(/[\\/]/).some(s => s === '.' || s === '..')) fail('INVALID_ABSOLUTE_PATH');
  return path.normalize(value);
}
function component(value) {
  if (typeof value !== 'string' || !value || value.length > 160 || /[\\/:*?"<>|#\x00-\x1f]/.test(value) ||
      /[. ]$/.test(value) || value === '.' || value === '..' || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(value)) fail('UNSAFE_FILENAME');
  return value;
}

// Literal RetroArch cfg values, NOT JSON strings and never executed. Narrower
// than libretro-common deliberately: ambiguous/duplicate/include syntax blocks.
function parseRetroArchSaveConfig(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_CONFIG_BYTES || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) fail('MALFORMED_CONFIG');
  const values = Object.create(null), seen = new Set();
  for (const line of text.replace(/^\ufeff/, '').split(/\r?\n/)) {
    if (/^\s*#\s*(include|reference)\b/i.test(line)) fail('CONFIG_INCLUDE_UNSUPPORTED');
    if (/^\s*(#.*)?$/.test(line)) continue;
    const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(?:"([^"\r\n]*)"|([^\s#";]+))\s*(?:#.*)?$/.exec(line);
    if (!match || seen.has(match[1])) fail('MALFORMED_CONFIG');
    seen.add(match[1]);
    if (KEYS.has(match[1])) values[match[1]] = match[2] ?? match[3];
  }
  return values;
}

async function inspect(filename, kind, optional = false) {
  const file = absolute(filename);
  const chain = [];
  for (let current = file; ; current = path.dirname(current)) {
    chain.unshift(current);
    if (path.dirname(current) === current) break;
  }
  for (let i = 0; i < chain.length; i++) {
    let stat;
    try { stat = await fs.lstat(chain[i]); }
    catch (e) { if (e.code === 'ENOENT' && optional) return null; throw e; }
    if (stat.isSymbolicLink()) fail('SYMLINK_PATH');
    if (i < chain.length - 1 && !stat.isDirectory()) fail('INVALID_ANCESTOR');
    if (i === chain.length - 1) {
      if (kind === 'file' ? !stat.isFile() : !stat.isDirectory()) fail('WRONG_PATH_TYPE');
      return stat;
    }
  }
}

async function readConfig(filename, optional, consulted) {
  const stat = await inspect(filename, 'file', optional);
  if (!stat) { consulted.push({ path: filename, absent: true }); return null; }
  if (stat.size > MAX_CONFIG_BYTES) fail('CONFIG_TOO_LARGE');
  let handle;
  try {
    handle = await fs.open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const opened = await handle.stat();
    if (!unchanged(stat, opened)) fail('CONFIG_CHANGED');
    const buffer = Buffer.alloc(MAX_CONFIG_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    const after = await handle.stat();
    if (length > MAX_CONFIG_BYTES || after.size > MAX_CONFIG_BYTES) fail('CONFIG_TOO_LARGE');
    if (!unchanged(opened, after) || length !== after.size) fail('CONFIG_CHANGED');
    // Recheck the path and every ancestor as well as the open descriptor:
    // atomic replacement can leave the descriptor pointing at the old file.
    const current = await inspect(filename, 'file');
    if (!unchanged(after, current)) fail('CONFIG_CHANGED');
    const bytes = buffer.subarray(0, length);
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { fail('INVALID_CONFIG_ENCODING'); }
    const values = parseRetroArchSaveConfig(text);
    consulted.push({ path: filename, sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
    return values;
  } finally { await handle?.close(); }
}

// SaveData/CloudSaves invoke assertCurrent synchronously, including gameRoot.
// Do not replace these reads with promises: ignored async checks permit I/O.
function inspectSync(filename, kind, optional = false) {
  const chain = [];
  for (let current = absolute(filename); ; current = path.dirname(current)) {
    chain.unshift(current);
    if (path.dirname(current) === current) break;
  }
  for (let i = 0; i < chain.length; i++) {
    let stat;
    try { stat = syncFs.lstatSync(chain[i]); }
    catch (error) { if (optional && error.code === 'ENOENT') return null; throw error; }
    if (stat.isSymbolicLink()) fail('CONFIG_CHANGED');
    if (i < chain.length - 1) { if (!stat.isDirectory()) fail('CONFIG_CHANGED'); }
    else {
      if (kind === 'file' ? !stat.isFile() : !stat.isDirectory()) fail('CONFIG_CHANGED');
      return stat;
    }
  }
}

function currentConfigHash(filename) {
  const stat = inspectSync(filename, 'file', true);
  if (!stat) return null;
  if (stat.size > MAX_CONFIG_BYTES) fail('CONFIG_CHANGED');
  let fd;
  try {
    fd = syncFs.openSync(filename, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const before = syncFs.fstatSync(fd);
    if (!unchanged(stat, before)) fail('CONFIG_CHANGED');
    const buffer = Buffer.alloc(MAX_CONFIG_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = syncFs.readSync(fd, buffer, length, buffer.length - length, length);
      if (!read) break;
      length += read;
    }
    const after = syncFs.fstatSync(fd);
    if (length > MAX_CONFIG_BYTES || length !== after.size || !unchanged(before, after) ||
        !unchanged(after, inspectSync(filename, 'file'))) fail('CONFIG_CHANGED');
    return crypto.createHash('sha256').update(buffer.subarray(0, length)).digest('hex');
  } finally { if (fd !== undefined) syncFs.closeSync(fd); }
}

function launchOptions(input, rom, corePath) {
  if (!Array.isArray(input.args) || input.args.some(s => typeof s !== 'string' || /[\0\r\n]/.test(s))) fail('INVALID_ARGV');
  let config = null, core = null, content = null, host = false;
  const append = [];
  for (let i = 0; i < input.args.length; i++) {
    const arg = input.args[i];
    if (['-f', '--fullscreen', '--verbose', '-v'].includes(arg)) continue;
    if (['-H', '--host'].includes(arg)) { host = true; continue; }
    if (['-C', '--connect'].includes(arg) || arg.startsWith('--connect=')) fail('NETPLAY_CLIENT_UNSUPPORTED');
    if (['--nick', '--port'].includes(arg)) { if (!input.args[++i] || input.args[i].startsWith('-')) fail('INVALID_ARGV'); continue; }
    if (['-c', '--config', '-L', '--libretro', '--appendconfig'].includes(arg)) {
      const value = input.args[++i];
      if (!value) fail('INVALID_ARGV');
      if (arg === '--appendconfig') {
        const files = value.split('|');
        if (!files.length || files.length > 10) fail('INVALID_ARGV');
        for (const file of files) append.push(absolute(file));
      } else if (arg === '-c' || arg === '--config') {
        if (config) fail('AMBIGUOUS_CONFIG'); config = absolute(value);
      } else { if (core) fail('AMBIGUOUS_CORE'); core = absolute(value); }
    } else if (arg.startsWith('-')) fail('UNSUPPORTED_ARGV');
    else { if (content) fail('MULTIPLE_CONTENT'); content = absolute(arg); }
  }
  if (!config) fail('EXPLICIT_CONFIG_REQUIRED');
  if (!core || !same(core, corePath) || !content || !same(content, rom)) fail('LAUNCH_IDENTITY_MISMATCH');
  if (append.length > 10 || new Set(append).size !== append.length) fail('AMBIGUOUS_CONFIG');
  return { config, append, host };
}

function bool(values, key) {
  if (!['true', 'false'].includes(values[key])) fail('EXPLICIT_BOOLEAN_REQUIRED');
  return values[key] === 'true';
}
function directory(value, runtimeDir) {
  if (typeof value !== 'string' || !value || value === 'default') fail('EXPLICIT_DIRECTORY_REQUIRED');
  // Upstream ':' expands relative to application executable. Avoid guessing
  // home/env/cwd/default roots; absolute paths work on native Unix too.
  if (/^:[\\/]/.test(value)) {
    const rel = value.slice(2);
    if (!rel || rel.split(/[\\/]/).some(p => !p || p === '.' || p === '..') || /[:*?]/.test(rel)) fail('INVALID_PORTABLE_PATH');
    return absolute(path.join(runtimeDir, ...rel.split(/[\\/]/)));
  }
  return absolute(value);
}

/** Read-only unless createDirectories is explicitly requested. No ROM contents
 * are read. Caller must preserve this input before launchPath becomes runtime.
 * Only core battery/NVRAM and per-game cards: never savestates/shared cards. */
async function resolveEffectiveRetroArchSaveContext(input, { createDirectories = false } = {}) {
  try {
    if (!input || input.runtimeVersion !== '1.19.1') fail('UNVERIFIED_RUNTIME');
    const profile = CORES[input.core];
    if (!profile || input.coreLibraryName !== profile.name) fail('UNVERIFIED_CORE');
    const binary = absolute(input.runtimeBinary), rom = absolute(input.romPath), corePath = absolute(input.corePath);
    const runtimeDir = path.dirname(binary);
    const extension = path.extname(rom).toLowerCase();
    if (!profile.extensions.includes(extension) || !new RegExp(`^${input.core}_libretro\\.(dll|so|dylib)$`, 'i').test(path.basename(corePath))) fail('UNSUPPORTED_CONTENT');
    if (process.platform !== 'win32' && /\.(exe|com)$/i.test(binary)) fail('NON_NATIVE_RUNTIME');
    const basename = component(path.basename(rom, path.extname(rom)));
    const contentDirName = component(path.basename(path.dirname(rom)));
    if (input.core === 'fbneo' && (!/^[a-z0-9_]+$/.test(input.driverName || '') || input.driverName !== basename)) fail('DRIVER_IDENTITY_REQUIRED');
    const options = launchOptions(input, rom, corePath);
    const runtimeStat = await inspect(binary, 'file'), coreStat = await inspect(corePath, 'file');
    const romStat = await inspect(rom, 'file'); // Metadata only: a synthetic fixture is sufficient.
    const consulted = [];
    const values = Object.assign(Object.create(null), await readConfig(options.config, false, consulted));
    for (const file of options.append) Object.assign(values, await readConfig(file, false, consulted));
    const overrideRoot = directory(values.rgui_config_directory, runtimeDir);
    if (bool(values, 'auto_overrides_enable')) {
      // RetroArch: base -> ordered append configs -> core -> content-dir -> ROM.
      for (const name of [profile.name, contentDirName, basename]) {
        const file = path.join(overrideRoot, profile.name, component(name) + '.cfg');
        Object.assign(values, await readConfig(file, true, consulted));
      }
    }
    const configured = directory(values.savefile_directory, runtimeDir);
    // RetroArch ignores missing explicit config roots. Never silently emulate
    // its fallback to a different profile/content path.
    await inspect(configured, 'directory');
    let root = bool(values, 'savefiles_in_content_dir') ? path.dirname(rom) : configured;
    if (bool(values, 'sort_savefiles_by_content_enable')) root = path.join(root, contentDirName);
    if (bool(values, 'sort_savefiles_enable')) root = path.join(root, profile.name);
    const sortedRoot = root;
    if (input.core === 'fbneo') root = path.join(root, 'fbneo');
    // Validate all intended roots before creating anything. Creation simply
    // fulfils the same intended directories as RetroArch, with no migration.
    for (const dir of [sortedRoot, root]) await inspect(dir, 'directory', true);
    if (createDirectories) {
      await fs.mkdir(root, { recursive: true });
      await inspect(root, 'directory');
    } else {
      if (!await inspect(root, 'directory', true)) fail('SAVE_DIRECTORY_NOT_READY');
    }
    const files = input.core !== 'fbneo' ? [basename + '.srm'] : [input.driverName + '.fs', input.driverName + '.memcard'];
    for (const name of files) await inspect(path.join(root, name), 'file', true);
    const identity = { core: input.core, coreLibraryName: profile.name, contentBasename: basename,
      runtimeVersion: input.runtimeVersion, driverName: input.driverName || null };
    // Local invalidation token, not a portable cloud identity or content digest.
    const artifacts = [[binary, runtimeStat], [corePath, coreStat], [rom, romStat]]
      .map(([file, stat]) => ({ path: file, size: stat.size, mtimeMs: stat.mtimeMs, ino: stat.ino }));
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify({ identity, root, consulted, artifacts })).digest('hex');
    const checkedConfigs = consulted.map(entry => ({ ...entry }));
    const checkedFiles = [...files];
    function assertCurrent() {
      try {
        for (const [file, expected] of [[binary, runtimeStat], [corePath, coreStat], [rom, romStat]]) {
          if (!unchanged(expected, inspectSync(file, 'file'))) fail('CONTEXT_CHANGED');
        }
        for (const entry of checkedConfigs) {
          if (currentConfigHash(entry.path) !== (entry.absent ? null : entry.sha256)) fail('CONTEXT_CHANGED');
        }
        inspectSync(configured, 'directory');
        inspectSync(root, 'directory');
        for (const name of checkedFiles) inspectSync(path.join(root, name), 'file', true);
      } catch { fail('CONTEXT_CHANGED'); }
      // Explicitly returns undefined, never a Promise.
    }
    assertCurrent();
    return { ok: true, directory: root, files, identity, fingerprint, consultedConfigs: consulted, assertCurrent,
      notice: 'Battery/NVRAM and per-game cards only; shared cards, state slots, settings and other ROMs excluded.' };
  } catch (error) {
    // No raw path/config/argv/credential data in failure reporting.
    return { ok: false, reason: error instanceof ContextError ? error.code :
      ['ENOENT', 'EACCES', 'EPERM'].includes(error.code) ? 'FILESYSTEM_UNAVAILABLE' : 'RESOLUTION_FAILED' };
  }
}

module.exports = { MAX_CONFIG_BYTES, parseRetroArchSaveConfig, resolveEffectiveRetroArchSaveContext };
