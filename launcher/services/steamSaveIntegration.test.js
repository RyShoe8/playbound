const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const steam = require('./steamAccountSaves');
const locations = require('./saveLocations');
const { createSaveData } = require('./SaveData');
const { createCloudSaves } = require('./CloudSaves');
const { createSaveOperations } = require('./saveOperations');

function fixture(t, external = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-owner-integration-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const client = path.join(root, 'client');
  fs.mkdirSync(path.join(client, 'config'), { recursive: true });
  fs.writeFileSync(path.join(client, 'steam.exe'), 'marker');
  const dir = account => external
    ? path.join(root, 'home', 'AppData', 'LocalLow', 'Example', 'Users', String(76561197960265728n + BigInt(account)))
    : path.join(client, 'userdata', String(account), '632360', 'remote', 'UserProfiles');
  for (const account of [1, 2]) {
    fs.mkdirSync(path.join(client, 'userdata', String(account)), { recursive: true });
    fs.mkdirSync(dir(account), { recursive: true });
    fs.writeFileSync(path.join(dir(account), 'profile.xml'), `<UserProfile><coins>${account}</coins></UserProfile>`);
    fs.writeFileSync(path.join(dir(account), 'debug.log'), 'excluded');
  }
  const select = account => fs.writeFileSync(path.join(client, 'config', 'loginusers.vdf'),
    `"users" { "76561197960265729" { "MostRecent" "${account === 1 ? 1 : 0}" } "76561197960265730" { "MostRecent" "${account === 2 ? 1 : 0}" } }`);
  select(1);
  const rule = external
    ? { requires: 'steam-account-root', path: { appId: '632360', location: { root: 'local-low', path: 'Example/Users' } } }
    : { steamAccount: { appId: '632360', child: 'remote/UserProfiles' } };
  const context = { home: path.join(root, 'home'), platform: 'win32', executable: path.join(root, 'Risk of Rain 2.exe'),
    fixes: { saves: { win32: { path: { directory: rule, files: ['*.xml'] }, verified: 'Synthetic; not gameplay tested' } } } };
  const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const objects = new Map(); const calls = [];
  let switchOnArchive = false; let corruptOwner = false; let omitOwner = false;
  const response = body => ({ ok: true, status: 200, json: async () => body });
  const cloud = createCloudSaves({ saveData: sd, apiBase: () => 'https://api.invalid', tempDir: () => root, fsp, path,
    authedFetch: async (url, init = {}) => {
      calls.push({ url, method: init.method });
      const u = new URL(url); const bits = u.pathname.split('/');
      const scope = bits[5];
      if (init.method === 'POST') {
        const { snapshotId } = JSON.parse(init.body);
        return response({ uploadUrl: `https://storage.invalid/${scope}/${snapshotId}` });
      }
      const entries = [...objects.keys()].filter(k => k.startsWith(`${scope}/`));
      if (bits[6] === 'download') {
        const id = u.searchParams.get('snapshot') || entries.at(-1)?.split('/')[1];
        if (!id) return { ok: false, status: 404 };
        return response({ downloadUrl: `https://storage.invalid/${scope}/${id}`, snapshotId: id });
      }
      return response({ snapshots: entries.map(k => ({ snapshotId: k.split('/')[1], uploadedAt: '2026-01-01T00:00:00.000Z' })) });
    },
    zipDir: async (source, dest) => {
      const files = {};
      for (const file of await fsp.readdir(source)) files[file] = await fsp.readFile(path.join(source, file), 'utf8');
      await fsp.writeFile(dest, JSON.stringify(files));
      if (switchOnArchive) select(2);
    },
    unzip: async (source, dest) => {
      const files = JSON.parse(await fsp.readFile(source, 'utf8'));
      if (corruptOwner || omitOwner) {
        const meta = JSON.parse(files['.playbound-snapshot.json']);
        if (corruptOwner) meta.owner.accountId = '2';
        if (omitOwner) delete meta.owner;
        files['.playbound-snapshot.json'] = JSON.stringify(meta);
      }
      for (const [file, data] of Object.entries(files)) await fsp.writeFile(path.join(dest, file), data);
    },
  });
  t.mock.method(global, 'fetch', async (url, init = {}) => {
    const key = new URL(url).pathname.slice(1);
    if (init.method === 'PUT') { objects.set(key, Buffer.from(init.body)); return { ok: true }; }
    const bytes = objects.get(key);
    return { ok: Boolean(bytes), status: bytes ? 200 : 404, arrayBuffer: async () => bytes };
  });
  let settings = { launcherToken: 'synthetic-test-token' };
  let contexts = 0;
  const controller = createSaveOperations({ saveData: sd, cloudSaves: cloud,
    contextFor: () => { contexts++; return context; }, loadSettings: () => structuredClone(settings), saveSettings: value => { settings = structuredClone(value); },
    captureSteamAccount: options => steam.captureSteamAccount({ ...options, steamRoot: client }) });
  const owner = account => ({ provider: 'steam', accountId: String(account), appId: '632360' });
  const options = account => ({ owner: owner(account), assertCurrent: () => {
    const binding = steam.captureSteamAccount({ steamRoot: client, platform: 'win32' });
    if (binding?.accountId !== String(account)) throw new Error('account changed');
  } });
  return { root, dir, select, sd, controller, context, rule, client, objects, calls, owner, options,
    settings: () => settings, contexts: () => contexts, switchOnArchive: () => { switchOnArchive = true; },
    corrupt: mode => { corruptOwner = mode === 'other'; omitOwner = mode === 'missing'; } };
}

test('manual lists, snapshots, restore and prune stay within owner scope', async t => {
  const f = fixture(t); const a = await f.controller.snapshot('risk-of-rain-2', 'official');
  const meta = JSON.parse(fs.readFileSync(path.join(a.dir, '.playbound-snapshot.json'), 'utf8'));
  assert.deepEqual(meta.owner, f.owner(1));
  assert.equal(meta.editionSlug, 'official');
  assert.equal(a.files, 1);
  f.select(2); const b = await f.controller.snapshot('risk-of-rain-2', 'official');
  assert.notEqual(path.dirname(a.dir), path.dirname(b.dir));
  assert.deepEqual((await f.controller.list('risk-of-rain-2', 'official')).snapshots.map(s => s.id), [b.id]);
  await assert.rejects(f.controller.restore('risk-of-rain-2', 'official', a.id), /not found/);
  // A forged cross-owner copy in B's namespace must fail before safety snapshot.
  const forged = path.join(f.sd.gameRoot('risk-of-rain-2', 'official', f.options(2)), a.id);
  fs.cpSync(a.dir, forged, { recursive: true });
  const before = fs.readdirSync(path.dirname(forged));
  await assert.rejects(f.controller.restore('risk-of-rain-2', 'official', a.id), /owner does not match/);
  assert.deepEqual(fs.readdirSync(path.dirname(forged)), before);
  assert.equal(fs.readFileSync(path.join(f.dir(2), 'profile.xml'), 'utf8'), '<UserProfile><coins>2</coins></UserProfile>');
  await f.sd.prune('risk-of-rain-2', 'official', 1, f.options(2));
  assert.ok(fs.existsSync(a.dir));
  f.select(1); fs.writeFileSync(path.join(f.dir(1), 'profile.xml'), 'new');
  await f.controller.restore('risk-of-rain-2', 'official', a.id);
  assert.equal(fs.readFileSync(path.join(f.dir(1), 'profile.xml'), 'utf8'), '<UserProfile><coins>1</coins></UserProfile>');
});

test('cloud upload/list/download and sync timestamps use account AND edition scopes', async t => {
  const f = fixture(t);
  const a = await f.controller.upload('risk-of-rain-2', 'official');
  assert.equal(f.contexts(), 1, 'one context per manual operation');
  assert.ok((await f.controller.syncStatus('risk-of-rain-2', 'official')).lastSyncedAt);
  f.select(2);
  const status = await f.controller.syncStatus('risk-of-rain-2', 'official');
  assert.equal(status.remote, null); assert.equal(status.lastSyncedAt, null);
  const b = await f.controller.upload('risk-of-rain-2', 'alloyed-collective');
  assert.equal(f.objects.size, 2); assert.equal(Object.keys(f.settings().saveSyncedAt).length, 2);
  const keys = [...f.objects.keys()]; assert.notEqual(keys[0].split('/')[0], keys[1].split('/')[0]);
  f.select(1);
  fs.rmSync(f.sd.gameRoot('risk-of-rain-2', 'official', f.options(1)), { recursive: true, force: true });
  fs.writeFileSync(path.join(f.dir(1), 'profile.xml'), 'new');
  await f.controller.download('risk-of-rain-2', 'official', a.snapshotId);
  assert.equal(fs.readFileSync(path.join(f.dir(1), 'profile.xml'), 'utf8'), '<UserProfile><coins>1</coins></UserProfile>');
  assert.equal(fs.readFileSync(path.join(f.dir(2), 'profile.xml'), 'utf8'), '<UserProfile><coins>2</coins></UserProfile>');
  assert.ok(b.snapshotId);
  assert.equal(fs.readFileSync(path.join(f.dir(1), 'debug.log'), 'utf8'), 'excluded');
});

test('external account-root cloud roundtrip preserves other accounts and separates storage scopes', async t => {
  const f = fixture(t, true);
  const a = await f.controller.upload('external-game', 'official');
  f.select(2);
  assert.equal((await f.controller.syncStatus('external-game', 'official')).remote, null);
  await f.controller.upload('external-game', 'official');
  assert.equal(f.objects.size, 2);
  f.select(1);
  fs.writeFileSync(path.join(f.dir(1), 'profile.xml'), 'changed');
  await f.controller.download('external-game', 'official', a.snapshotId);
  assert.equal(fs.readFileSync(path.join(f.dir(1), 'profile.xml'), 'utf8'), '<UserProfile><coins>1</coins></UserProfile>');
  assert.equal(fs.readFileSync(path.join(f.dir(2), 'profile.xml'), 'utf8'), '<UserProfile><coins>2</coins></UserProfile>');
  f.corrupt('other');
  await assert.rejects(f.controller.download('external-game', 'official', a.snapshotId), /owner does not match/);
});
test('external account-root upload aborts when account changes before network I/O', async t => {
  const f = fixture(t, true); f.switchOnArchive();
  await assert.rejects(f.controller.upload('external-game'), /changed/);
  assert.equal(f.objects.size, 0); assert.equal(f.calls.length, 0);
});
test('external account root requires prelaunch capture and rejects a redirected user home', async t => {
  const f = fixture(t, true);
  await assert.rejects(f.controller.afterPlay('external-game'), /not captured/);
  await f.controller.captureLaunch('external-game');
  f.context.home = path.join(f.root, 'different-home');
  await assert.rejects(f.controller.afterPlay('external-game'), /changed/);
  assert.equal(fs.existsSync(f.context.home), false);
});
test('cloud archive missing/wrong owner cannot inherit cached metadata or touch live saves', async t => {
  const f = fixture(t); const snap = await f.controller.upload('risk-of-rain-2', 'official');
  const localRoot = f.sd.gameRoot('risk-of-rain-2', 'official', f.options(1));
  const before = fs.readdirSync(localRoot);
  fs.writeFileSync(path.join(f.dir(1), 'profile.xml'), 'keep');
  for (const mode of ['other', 'missing']) {
    f.corrupt(mode);
    await assert.rejects(f.controller.download('risk-of-rain-2', 'official', snap.snapshotId), /owner does not match/);
    assert.equal(fs.readFileSync(path.join(f.dir(1), 'profile.xml'), 'utf8'), 'keep');
    assert.deepEqual(fs.readdirSync(localRoot), before);
  }
});

test('prelaunch owner is required and never recaptured after game exit', async t => {
  const f = fixture(t);
  await assert.rejects(f.controller.afterPlay('risk-of-rain-2', 'official'), /not captured/);
  await f.controller.captureLaunch('risk-of-rain-2', 'official');
  f.select(2);
  await assert.rejects(f.controller.afterPlay('risk-of-rain-2', 'official'), /changed/);
  assert.equal(fs.existsSync(f.sd.gameRoot('risk-of-rain-2', 'official', f.options(2))), false);
  await f.controller.captureLaunch('risk-of-rain-2', 'official');
  const captured = await f.controller.afterPlay('risk-of-rain-2', 'official');
  assert.equal(captured.status, 'captured');
  f.select(0); await f.controller.captureLaunch('risk-of-rain-2', 'official'); f.select(1);
  await assert.rejects(f.controller.afterPlay('risk-of-rain-2', 'official'), /missing, ambiguous/);
});

test('mid-upload account switch fails before network upload and never marks a new owner synced', async t => {
  const f = fixture(t); f.switchOnArchive();
  await assert.rejects(f.controller.upload('risk-of-rain-2', 'official'), /changed/);
  assert.equal(f.objects.size, 0); assert.equal(f.calls.length, 0);
  assert.equal(f.settings().saveSyncedAt, undefined);
});

test('legacy unowned snapshot restored through owner scope is rejected before mutation', async t => {
  const f = fixture(t);
  const legacy = await f.sd.snapshot('risk-of-rain-2', 'official', f.dir(1), { filter: { directory: f.dir(1), files: ['*.xml'] } });
  const scoped = f.sd.gameRoot('risk-of-rain-2', 'official', f.options(1));
  fs.mkdirSync(scoped, { recursive: true }); fs.cpSync(legacy.dir, path.join(scoped, legacy.id), { recursive: true });
  await assert.rejects(f.controller.restore('risk-of-rain-2', 'official', legacy.id), /owner does not match/);
  assert.equal((await f.controller.list('risk-of-rain-2', 'official')).snapshots.length, 0);
  await assert.rejects(f.sd.snapshot('risk-of-rain-2', 'official', f.dir(1), { filter: f.context.fixes.saves.win32.path }), /owner binding/);
});

test('Steam selector resolves no path without a binding or on an unsupported runtime', t => {
  const f = fixture(t);
  assert.equal(locations.saveDirFor('risk-of-rain-2', f.context), null);
  const binding = steam.captureSteamAccount({ steamRoot: f.client, platform: 'win32' });
  assert.equal(locations.saveDirFor('risk-of-rain-2', { ...f.context, steamAccountBinding: binding }), f.dir(1));
  assert.equal(locations.saveDirFor('risk-of-rain-2', { ...f.context, platform: 'linux', steamAccountBinding: binding }), null);
});

test('ordinary after-play preserves unsupported/no-saves results and resolves the exit-time root', async () => {
  let context = { supported: false, dir: null };
  const snapshots = [];
  const controller = createSaveOperations({
    contextFor: () => context,
    locations: {
      steamAccountRuleFor: () => null,
      supportsCloudSaves: (_slug, ctx) => ctx.supported,
      saveDirFor: (_slug, ctx) => ctx.dir,
      policyFor: () => ({}),
    },
    saveData: { snapshot: async (_slug, _edition, dir) => { snapshots.push(dir); return { status: 'captured' }; }, prune: async () => {} },
    cloudSaves: {}, loadSettings: () => ({}), saveSettings: () => {},
    captureSteamAccount: () => { throw new Error('ordinary game must not inspect Steam'); },
  });
  await controller.captureLaunch('unsupported');
  assert.deepEqual(await controller.afterPlay('unsupported'), { status: 'unsupported' });
  assert.deepEqual(await controller.afterPlay('unsupported-without-launch'), { status: 'unsupported' });
  context = { supported: true, dir: null };
  await controller.captureLaunch('missing-root');
  assert.deepEqual(await controller.afterPlay('missing-root'), { status: 'no-saves' });
  await assert.rejects(controller.snapshot('missing-root'), { code: 'SAVE_PATH_UNKNOWN' });
  context = { supported: true, dir: 'launch-root' };
  await controller.captureLaunch('ordinary');
  context = { supported: true, dir: 'exit-root' };
  assert.equal((await controller.afterPlay('ordinary')).status, 'captured');
  assert.deepEqual(snapshots, ['exit-root']);
});

for (const mode of ['filtered', 'selected', 'whole-tree']) {
  test(`${mode} restore rejects an account switch during staging before live mutation`, async t => {
    const f = fixture(t);
    const selection = mode === 'filtered' ? { filter: f.context.fixes.saves.win32.path }
      : mode === 'selected' ? { only: ['profile.xml'] } : {};
    const opts = { ...f.options(1), ...selection };
    const snap = await f.sd.snapshot('risk-of-rain-2', 'official', f.dir(1), opts);
    fs.writeFileSync(path.join(f.dir(1), 'profile.xml'), 'live progress');
    const copy = fsp.copyFile;
    let switched = false;
    t.mock.method(fsp, 'copyFile', async (from, to, ...args) => {
      const result = await copy.call(fsp, from, to, ...args);
      if (!switched && /\.pb-filter-stage-|\.pb-save-restore-|\.playbound-restore-staging/.test(to)) {
        switched = true; f.select(2);
      }
      return result;
    });
    await assert.rejects(f.sd.restore('risk-of-rain-2', 'official', f.dir(1), snap.id, opts), /account changed/);
    assert.equal(switched, true);
    assert.equal(fs.readFileSync(path.join(f.dir(1), 'profile.xml'), 'utf8'), 'live progress');
    assert.equal(fs.readFileSync(path.join(f.dir(2), 'profile.xml'), 'utf8'), '<UserProfile><coins>2</coins></UserProfile>');
  });
}

for (const boundary of ['open', 'read']) {
  test(`Steam identity replacement during ${boundary} fails closed`, t => {
    const f = fixture(t);
    const filename = path.join(f.client, 'config', 'loginusers.vdf');
    if (boundary === 'open') {
      const open = fs.openSync;
      let swapped = false;
      t.mock.method(fs, 'openSync', (file, ...args) => {
        if (file === filename && !swapped) {
          swapped = true;
          fs.renameSync(filename, filename + '.old');
          f.select(2);
        }
        return open.call(fs, file, ...args);
      });
    } else {
      const read = fs.readSync;
      t.mock.method(fs, 'readSync', (...args) => {
        const result = read.apply(fs, args);
        fs.renameSync(filename, filename + '.old');
        f.select(2);
        return result;
      });
    }
    assert.equal(steam.captureSteamAccount({ steamRoot: f.client, platform: 'win32' }), null);
  });
}
