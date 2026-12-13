const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createSaveData } = require('./SaveData');
const { createCloudSaves } = require('./CloudSaves');
const { createSaveOperations } = require('./saveOperations');
const julius = require('./juliusSaveRoot');

// Synthetic pinned executable/assets only: no game execution or gameplay claims.
function fixture(t, { beforeNativeSaveCheck } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-julius-cloud-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const executable = path.join(root, 'julius.exe');
  fs.writeFileSync(executable, 'synthetic');
  const other = path.join(root, 'other');
  fs.mkdirSync(other);
  for (const dir of [root, other]) {
    fs.writeFileSync(path.join(dir, 'c3.eng'), Buffer.alloc(8028));
    fs.writeFileSync(path.join(dir, 'c3_mm.eng'), Buffer.alloc(32024));
    fs.writeFileSync(path.join(dir, 'mission.sav'), dir === root ? 'campaign' : 'other campaign');
    fs.writeFileSync(path.join(dir, 'julius.ini'), 'local settings');
    fs.writeFileSync(path.join(dir, 'auth.json'), 'synthetic unrelated auth');
  }
  fs.writeFileSync(path.join(root, 'autosave.sav'), 'autosave');
  const rule = { version: '1.8.0', platform: 'win32', executableSha256: crypto.createHash('sha256').update('synthetic').digest('hex') };
  const context = { platform: 'win32', executable,
    nativeSaveLaunch: { platform: 'win32', executable, cwd: root, args: [], home: root, appData: root },
    fixes: { saves: { win32: { verified: 'Synthetic integration only; not gameplay tested', path: {
      directory: { requires: 'julius-root', path: rule }, files: ['*.sav'],
    } } } },
  };
  const sd = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const objects = new Map();
  const calls = [];
  const hooks = {};
  const response = body => ({ ok: true, status: 200, json: async () => body });
  const cloud = createCloudSaves({ saveData: sd, apiBase: () => 'https://api.invalid', tempDir: () => root, fsp, path,
    authedFetch: async (url, init = {}) => {
      calls.push({ url, method: init.method });
      const u = new URL(url), bits = u.pathname.split('/'), scope = bits[5];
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
    // Fake archive transport, with actual SaveData selection, metadata and restore.
    zipDir: async (source, dest) => {
      const files = {};
      for (const file of await fsp.readdir(source)) files[file] = await fsp.readFile(path.join(source, file), 'utf8');
      await fsp.writeFile(dest, JSON.stringify(files));
    },
    unzip: async (source, dest) => {
      const files = JSON.parse(await fsp.readFile(source, 'utf8'));
      for (const [file, data] of Object.entries(files)) await fsp.writeFile(path.join(dest, file), data);
    },
  });
  t.mock.method(global, 'fetch', async (url, init = {}) => {
    const key = new URL(url).pathname.slice(1);
    if (init.method === 'PUT') {
      objects.set(key, Buffer.from(init.body));
      hooks.put?.();
      return { ok: true };
    }
    const bytes = objects.get(key);
    hooks.get?.();
    return { ok: Boolean(bytes), status: bytes ? 200 : 404, arrayBuffer: async () => bytes };
  });
  let settings = { launcherToken: 'synthetic-test-token', unrelatedPreference: 'keep' };
  let settingsWrites = 0;
  const bindingSpy = t.mock.method(julius, 'bindJuliusSaveRoot');
  const ops = createSaveOperations({ saveData: sd, cloudSaves: cloud, contextFor: () => context,
    loadSettings: () => structuredClone(settings),
    saveSettings: value => { settings = structuredClone(value); settingsWrites++; },
    assertNativeSaveClosed: () => {}, // Synthetic fixture has no running game process.
    beforeNativeSaveCheck,
  });
  return { root, other, sd, ops, objects, calls, hooks, bindingSpy,
    switchRoot: () => { context.nativeSaveLaunch.args = [other]; },
    settings: () => settings, settingsWrites: () => settingsWrites,
    clearSnapshots: () => fs.rmSync(sd.gameRoot('caesar-3', 'julius'), { recursive: true, force: true }),
  };
}

test('Julius cloud upload/download roundtrip restores only *.sav and preserves settings/auth', async t => {
  const f = fixture(t);
  const uploaded = await f.ops.upload('caesar-3', 'julius');
  assert.equal(uploaded.status, 'uploaded');
  const archive = JSON.parse([...f.objects.values()][0].toString());
  assert.deepEqual(Object.keys(archive).sort(), ['.playbound-snapshot.json', 'autosave.sav', 'mission.sav']);
  f.clearSnapshots(); // Require the remote payload, not the existing local snapshot.
  fs.writeFileSync(path.join(f.root, 'mission.sav'), 'new local campaign');
  fs.unlinkSync(path.join(f.root, 'autosave.sav'));
  fs.writeFileSync(path.join(f.root, 'julius.ini'), 'changed local settings');
  assert.equal((await f.ops.download('caesar-3', 'julius', uploaded.snapshotId)).status, 'restored');
  assert.equal(fs.readFileSync(path.join(f.root, 'mission.sav'), 'utf8'), 'campaign');
  assert.equal(fs.readFileSync(path.join(f.root, 'autosave.sav'), 'utf8'), 'autosave');
  assert.equal(fs.readFileSync(path.join(f.root, 'julius.ini'), 'utf8'), 'changed local settings');
  assert.equal(fs.readFileSync(path.join(f.root, 'auth.json'), 'utf8'), 'synthetic unrelated auth');
  assert.equal(fs.readFileSync(path.join(f.other, 'mission.sav'), 'utf8'), 'other campaign');
  assert.equal(f.settings().launcherToken, 'synthetic-test-token');
  assert.equal(f.settings().unrelatedPreference, 'keep');
  assert.equal(f.settingsWrites(), 2);
  assert.ok(f.calls.every(c => new URL(c.url).pathname.startsWith('/api/launcher/saves/caesar-3/julius')));
});

test('Julius root changed during upload transport rejects completion and does not mark synced', async t => {
  const f = fixture(t);
  f.hooks.put = f.switchRoot;
  await assert.rejects(f.ops.upload('caesar-3', 'julius'), { code: 'SAVE_ROOT_CHANGED' });
  assert.equal(f.objects.size, 1); // Sent original snapshot; cannot undo an already completed PUT.
  assert.equal(JSON.parse([...f.objects.values()][0])['mission.sav'], 'campaign');
  assert.equal(f.settingsWrites(), 0);
  assert.equal(fs.readFileSync(path.join(f.other, 'mission.sav'), 'utf8'), 'other campaign');
});

test('Julius root changed during download transport rejects restore into either root', async t => {
  const f = fixture(t);
  const uploaded = await f.ops.upload('caesar-3', 'julius');
  f.clearSnapshots();
  fs.writeFileSync(path.join(f.root, 'mission.sav'), 'unsynced local progress');
  const settingsBefore = structuredClone(f.settings());
  f.hooks.get = f.switchRoot;
  await assert.rejects(f.ops.download('caesar-3', 'julius', uploaded.snapshotId), { code: 'SAVE_ROOT_CHANGED' });
  assert.equal(fs.readFileSync(path.join(f.root, 'mission.sav'), 'utf8'), 'unsynced local progress');
  assert.equal(fs.readFileSync(path.join(f.other, 'mission.sav'), 'utf8'), 'other campaign');
  assert.deepEqual(f.settings(), settingsBefore);
  assert.equal(f.settingsWrites(), 1);
});

test('Julius prelaunch binding is reused after play and a changed valid root is never recaptured', async t => {
  const f = fixture(t);
  await assert.rejects(f.ops.afterPlay('caesar-3', 'julius'), /not captured/);
  assert.equal(f.bindingSpy.mock.callCount(), 0);
  await f.ops.captureLaunch('caesar-3', 'julius');
  assert.equal(f.bindingSpy.mock.callCount(), 1);
  const first = await f.ops.afterPlay('caesar-3', 'julius');
  assert.equal(first.cloudStatus, 'uploaded');
  const saved = [...f.objects.keys()];
  assert.equal(saved.length, 1);
  assert.equal(f.bindingSpy.mock.callCount(), 1);
  await f.ops.captureLaunch('caesar-3', 'julius');
  assert.equal(f.bindingSpy.mock.callCount(), 2);
  f.switchRoot();
  await assert.rejects(f.ops.afterPlay('caesar-3', 'julius'), { code: 'SAVE_ROOT_CHANGED' });
  assert.equal(f.bindingSpy.mock.callCount(), 2);
  await assert.rejects(f.ops.afterPlay('caesar-3', 'julius'), /not captured/);
  assert.equal(f.bindingSpy.mock.callCount(), 2);
  assert.deepEqual([...f.objects.keys()], saved);
});

test('Julius async native check yields and rejects an external game start during download', async t => {
  let externalRunning = false;
  let transportReached = false;
  let checksAfterTransport = 0;
  let yieldedChecks = 0;
  const f = fixture(t, { beforeNativeSaveCheck: async (slug, runtime) => {
    assert.equal(slug, 'caesar-3');
    assert.equal(runtime.executable, path.join(f.root, 'julius.exe'));
    assert.equal(runtime.cwd, f.root);
    // A fresh asynchronous process probe, not a synchronous cached closed result.
    await new Promise(resolve => setImmediate(() => {
      yieldedChecks++;
      resolve();
    }));
    if (transportReached) checksAfterTransport++;
    if (externalRunning) throw Object.assign(new Error('Close the externally started game'), { code: 'GAME_RUNNING' });
  } });
  const uploaded = await f.ops.upload('caesar-3', 'julius');
  assert.equal(uploaded.status, 'uploaded');
  assert.ok(yieldedChecks > 0);
  f.clearSnapshots();
  fs.writeFileSync(path.join(f.root, 'mission.sav'), 'unsynced local progress');
  fs.unlinkSync(path.join(f.root, 'autosave.sav'));
  const settingsBefore = structuredClone(f.settings());
  const checksBefore = yieldedChecks;
  f.hooks.get = () => {
    transportReached = true;
    // Simulates a game started outside the launcher while storage responds.
    externalRunning = true;
  };
  await assert.rejects(f.ops.download('caesar-3', 'julius', uploaded.snapshotId), { code: 'GAME_RUNNING' });
  assert.equal(transportReached, true);
  assert.ok(checksAfterTransport > 0, 'fresh async check must run after remote transport');
  assert.ok(yieldedChecks > checksBefore, 'download must await event-loop-yielding checks');
  assert.equal(fs.readFileSync(path.join(f.root, 'mission.sav'), 'utf8'), 'unsynced local progress');
  assert.equal(fs.existsSync(path.join(f.root, 'autosave.sav')), false);
  assert.equal(fs.readFileSync(path.join(f.root, 'julius.ini'), 'utf8'), 'local settings');
  assert.equal(fs.readFileSync(path.join(f.root, 'auth.json'), 'utf8'), 'synthetic unrelated auth');
  assert.equal(fs.readFileSync(path.join(f.other, 'mission.sav'), 'utf8'), 'other campaign');
  assert.deepEqual(f.settings(), settingsBefore);
  assert.equal(f.settingsWrites(), 1);
});
