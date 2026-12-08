const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const steam = require('./steamAccountSaves');
const { createSaveData } = require('./SaveData');
const id = account => String(76561197960265728n + BigInt(account));
const user = (account, recent = '1') => `"${id(account)}" { "AccountName" "ignored-name" "MostRecent" "${recent}" "Timestamp" "9999999999" }`;
const vdf = (...users) => `"users" { ${users.join('\n')} }`;

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-steam-owner-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const client = path.join(root, 'client');
  fs.mkdirSync(path.join(client, 'config'), { recursive: true });
  fs.writeFileSync(path.join(client, 'steam.exe'), 'synthetic client marker');
  const login = text => fs.writeFileSync(path.join(client, 'config', 'loginusers.vdf'), text);
  const account = n => fs.mkdirSync(path.join(client, 'userdata', String(n)), { recursive: true });
  account(1); account(2); login(vdf(user(1), user(2, '0')));
  const capture = () => steam.captureSteamAccount({ steamRoot: client, platform: 'win32' });
  const resolve = binding => steam.resolveSteamAccountSave(binding, { appId: '632360', child: 'remote/UserProfiles' }, { platform: 'win32' });
  return { root, client, login, capture, resolve };
}

test('SteamID64 conversion is exact and rejects non-individual or zero identities', () => {
  assert.equal(steam.accountIdFromSteamId64(id(123456789)), '123456789');
  assert.equal(steam.accountIdFromSteamId64(id(4294967295n)), '4294967295');
  for (const bad of [id(0), id(4294967296n), '-1', '1', 76561197960265729, '76561197960265729x'])
    assert.equal(steam.accountIdFromSteamId64(bad), null);
});

test('unique MostRecent selects identity, never timestamps or directory modification time', () => {
  assert.equal(steam.parseLoginUsers(vdf(user(1), user(2, '0'))), '1');
  assert.equal(steam.parseLoginUsers('\ufeff// header\n' + vdf(user(2, '0'), user(1))), '1');
  assert.equal(steam.parseLoginUsers(vdf(`"${id(1)}" { "MostRecent" "1" "PersonaName" "quote \\" }`)), null);
});

test('missing, multiple, duplicate, malformed and nonnumeric identities fail closed', () => {
  const invalid = [vdf(), vdf(user(1, '0')), vdf(user(1), user(2)), vdf(user(1), user(1)),
    vdf(user(1, 'true')), vdf(`"${id(1)}" { "Timestamp" "9999999999" }`),
    vdf(`"${id(1)}" { "MostRecent" "1" "mostrecent" "0" }`),
    vdf(user(1)).slice(0, -1), vdf(user(1)) + ' "extra" "value"',
    '"users" { "invalid" { "MostRecent" "1" } }', 'x'.repeat(512 * 1024 + 1)];
  for (const input of invalid) assert.equal(steam.parseLoginUsers(input), null);
});

test('client root and owner are explicit; missing save directory is resolved without creating it', t => {
  const f = fixture(t); const binding = f.capture(); const result = f.resolve(binding);
  assert.deepEqual(binding, { steamRoot: f.client, accountId: '1' });
  assert.equal(result.directory, path.join(f.client, 'userdata', '1', '632360', 'remote', 'UserProfiles'));
  assert.deepEqual(result.owner, { provider: 'steam', accountId: '1', appId: '632360' });
  assert.equal(fs.existsSync(result.directory), false);
  assert.equal(JSON.stringify(result).includes('ignored-name'), false);
  assert.equal(steam.captureSteamAccount({ steamRoot: path.join(f.root, 'game-library'), platform: 'win32' }), null);
  assert.equal(steam.captureSteamAccount({ steamRoot: f.client, platform: 'linux' }), null);
  assert.equal(steam.captureSteamAccount({ steamRoot: 'relative', platform: 'win32' }), null);
});

test('changed selection, missing account directory and missing client markers fail closed', t => {
  const f = fixture(t); const binding = f.capture();
  f.login(vdf(user(1, '0'), user(2)));
  assert.equal(f.resolve(binding), null);
  f.login(vdf(user(3)));
  assert.equal(f.capture(), null);
  f.login(vdf(user(1)));
  fs.unlinkSync(path.join(f.client, 'steam.exe'));
  assert.equal(f.capture(), null);
});

test('selector rejects traversal, invalid app IDs and arbitrary path components', t => {
  const f = fixture(t); const binding = f.capture();
  for (const child of ['', '../other', 'remote/../other', '/absolute', 'remote\\UserProfiles', 'remote/*', 'remote/./UserProfiles'])
    assert.equal(steam.resolveSteamAccountSave(binding, { appId: '632360', child }, { platform: 'win32' }), null);
  for (const appId of ['0', '../632360', '4294967296', '0632360', 632360])
    assert.equal(steam.resolveSteamAccountSave(binding, { appId, child: 'remote/UserProfiles' }, { platform: 'win32' }), null);
});

test('linked account directories are never traversed', t => {
  const f = fixture(t); const account = path.join(f.client, 'userdata', '1');
  fs.rmdirSync(account);
  const other = path.join(f.root, 'other-account'); fs.mkdirSync(other);
  fs.symlinkSync(other, account, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(f.capture(), null);
});

test('unreadable identity errors contain no account name or file contents', t => {
  const f = fixture(t); const original = fs.lstatSync;
  try {
    fs.lstatSync = filename => {
      if (filename.endsWith('loginusers.vdf')) throw Object.assign(new Error('private content'), { code: 'EACCES' });
      return original(filename);
    };
    assert.throws(f.capture, { message: 'Steam save identity is unreadable' });
  } finally { fs.lstatSync = original; }
});

test('owner validation rejects other account/app and unbound legacy snapshots', () => {
  const owner = { provider: 'steam', accountId: '1', appId: '632360' };
  assert.doesNotThrow(() => steam.assertSteamSnapshotOwner({ ...owner }, owner));
  for (const other of [null, {}, { ...owner, accountId: '2' }, { ...owner, appId: '2781620' }, { ...owner, provider: 'epic' }, { ...owner, extra: true }])
    assert.throws(() => steam.assertSteamSnapshotOwner(other, owner), /owner does not match/);
});

test('synthetic profile restore contract preserves other account and excludes Steam credentials', async t => {
  const f = fixture(t); const binding = f.capture(); const target = f.resolve(binding);
  const profile = '0123456789abcdef0123456789abcdef.xml';
  fs.mkdirSync(target.directory, { recursive: true });
  fs.writeFileSync(path.join(target.directory, profile), '<UserProfile><coins>5</coins></UserProfile>');
  fs.writeFileSync(path.join(target.directory, 'debug.log'), 'keep local log');
  const sd = createSaveData({ snapshotRoot: path.join(f.root, 'snapshots') });
  const filter = { directory: target.directory, files: ['*.xml'] };
  const snap = await sd.snapshot('risk-of-rain-2', 'official', target.directory, { filter });
  assert.equal(snap.files, 1);
  // Parent integration must persist this owner in snapshot/archive metadata.
  const savedOwner = { ...target.owner };
  f.login(vdf(user(1, '0'), user(2)));
  const other = f.resolve(f.capture());
  fs.mkdirSync(other.directory, { recursive: true });
  fs.writeFileSync(path.join(other.directory, profile), 'OTHER ACCOUNT');
  assert.throws(() => steam.assertSteamSnapshotOwner(savedOwner, other.owner));
  assert.equal(fs.readFileSync(path.join(other.directory, profile), 'utf8'), 'OTHER ACCOUNT');
  assert.equal(f.resolve(binding), null, 'old context cannot silently follow account switch');
  f.login(vdf(user(1), user(2, '0')));
  const current = f.resolve(binding); steam.assertSteamSnapshotOwner(savedOwner, current.owner);
  fs.writeFileSync(path.join(current.directory, profile), 'changed');
  await sd.restore('risk-of-rain-2', 'official', current.directory, snap.id, { filter });
  assert.equal(fs.readFileSync(path.join(current.directory, profile), 'utf8'), '<UserProfile><coins>5</coins></UserProfile>');
  assert.equal(fs.readFileSync(path.join(current.directory, 'debug.log'), 'utf8'), 'keep local log');
  assert.equal(fs.existsSync(path.join(snap.dir, 'loginusers.vdf')), false);
});
