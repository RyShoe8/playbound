'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { checkSaveOwnership, assertSaveOwnership } = require('./steamAccountSaves');
const { createSaveData } = require('./SaveData');
const { createCloudSaves } = require('./CloudSaves');
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return { promise, resolve, reject }; }
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-async-save-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const live = path.join(root, 'live'); fs.mkdirSync(live);
  fs.writeFileSync(path.join(live, 'slot.sav'), 'original');
  const sd = createSaveData({ snapshotRoot: path.join(root, 'history') });
  return { root, live, sd, read: () => fs.readFileSync(path.join(live, 'slot.sav'), 'utf8') };
}
test('async preflight completes before sync assertion; sync API remains immediate', async () => {
  const gate = deferred(), order = [];
  const pending = checkSaveOwnership(null, null, () => order.push('assert'), async () => { order.push('start'); await gate.promise; order.push('ready'); });
  await tick(); assert.deepEqual(order, ['start']); gate.resolve(); await pending;
  assert.deepEqual(order, ['start','ready','assert']);
  assertSaveOwnership(null, null, () => order.push('sync')); assert.equal(order.at(-1), 'sync');
  await assert.rejects(checkSaveOwnership(null, null, () => assert.fail('must not assert'), async () => { throw Error('preflight rejected'); }), /preflight rejected/);
});
test('initial rejected async preflight prevents snapshot writes', async t => {
  const f = fixture(t);
  await assert.rejects(f.sd.snapshot('game','official',f.live,{ beforeAssert: async () => { await tick(); throw Error('closed check failed'); } }), /closed check failed/);
  assert.equal(fs.existsSync(path.join(f.root, 'history')), false); assert.equal(f.read(), 'original');
});
for (const mode of ['whole','selected','filtered']) {
  test(`${mode} restore awaits rejected preflight after staging before live mutation`, async t => {
    const f = fixture(t), options = mode === 'selected' ? { only: ['slot.sav'] } : mode === 'filtered' ? { filter: { directory: f.live, files: ['slot.sav'] } } : {};
    const snap = await f.sd.snapshot('game','official',f.live,options);
    fs.writeFileSync(path.join(f.live,'slot.sav'),'keep live');
    let staged = false, assertedAfterStage = false;
    const originalCopy = fsp.copyFile;
    t.mock.method(fsp, 'copyFile', async (from,to,...rest) => {
      const result = await originalCopy(from,to,...rest);
      if (/restore-staging|pb-save-restore-|pb-filter-stage-/.test(to)) staged = true;
      return result;
    });
    await assert.rejects(f.sd.restore('game','official',f.live,snap.id,{ ...options,
      beforeAssert: async () => { await tick(); if (staged) throw Error('changed after stage'); },
      assertCurrent: () => { if (staged) assertedAfterStage = true; },
    }), /changed after stage/);
    assert.equal(staged, true); assert.equal(assertedAfterStage, false); assert.equal(f.read(),'keep live');
  });
}
test('restore forwards async preflight into its nested safety snapshot', async t => {
  const f = fixture(t), snap = await f.sd.snapshot('game','official',f.live);
  fs.writeFileSync(path.join(f.live,'slot.sav'),'keep live');
  let copyingSafety = false; const originalCopy = fsp.copyFile;
  t.mock.method(fsp,'copyFile',async (from,to,...rest) => { const result = await originalCopy(from,to,...rest); if (from === path.join(f.live,'slot.sav')) copyingSafety = true; return result; });
  await assert.rejects(f.sd.restore('game','official',f.live,snap.id,{ beforeAssert: async () => { await tick(); if (copyingSafety) throw Error('safety preflight'); } }), /safety preflight/);
  assert.equal(f.read(),'keep live'); assert.equal((await f.sd.list('game','official')).length,1);
});
function cloudFixture(t, f) {
  let archive, extracted = false;
  const cloud = createCloudSaves({ saveData: f.sd, apiBase: () => 'https://api.invalid', tempDir: () => f.root, fsp, path,
    authedFetch: async (_url, init) => ({ ok: true, json: async () => init.method === 'POST' ? { uploadUrl: 'https://storage.invalid/file' } : { downloadUrl: 'https://storage.invalid/file', snapshotId: archive.id } }),
    zipDir: async (dir, file) => { const files = {}; for (const name of await fsp.readdir(dir)) files[name] = (await fsp.readFile(path.join(dir,name))).toString('base64'); await fsp.writeFile(file,JSON.stringify(files)); },
    unzip: async (file,dir) => { const files = JSON.parse(await fsp.readFile(file,'utf8')); for (const [name,data] of Object.entries(files)) await fsp.writeFile(path.join(dir,name),Buffer.from(data,'base64')); extracted = true; },
  });
  t.mock.method(global,'fetch',async (_url,init) => {
    if (init?.method === 'PUT') { const bytes = Buffer.from(init.body); const files = JSON.parse(bytes.toString()); archive = { bytes, id: JSON.parse(Buffer.from(files['.playbound-snapshot.json'],'base64').toString()).id }; return { ok: true }; }
    return { ok: true, arrayBuffer: async () => archive.bytes };
  });
  return { cloud, extracted: () => extracted };
}
test('cloud download awaits preflight after extraction before real restore; rejection preserves live saves', async t => {
  const f = fixture(t), c = cloudFixture(t,f); await c.cloud.upload('game','official',f.live);
  fs.writeFileSync(path.join(f.live,'slot.sav'),'keep live');
  const gate=deferred(), entered=deferred(); let syncReached=false;
  const pending=c.cloud.download('game','official',f.live,null,{
    beforeAssert: async () => { if(c.extracted()) { entered.resolve(); await gate.promise; } },
    assertCurrent: () => { if(c.extracted()) syncReached=true; },
  });
  const rejected=assert.rejects(pending,/external process started/);
  await entered.promise; await tick(); assert.equal(f.read(),'keep live'); assert.equal(syncReached,false);
  gate.reject(Error('external process started')); await rejected; assert.equal(f.read(),'keep live');
});
test('cloud roundtrip forwards async preflights through snapshot and restore boundaries', async t => {
  const f=fixture(t), c=cloudFixture(t,f); let before=0, checked=0;
  const options={ beforeAssert: async () => { await tick(); before++; }, assertCurrent: () => { checked++; assert.equal(before,checked); } };
  await c.cloud.upload('game','official',f.live,options);
  assert.ok(before >= 7,'includes real nested snapshot checks');
  fs.writeFileSync(path.join(f.live,'slot.sav'),'changed');
  const prior=before; const restored=await c.cloud.download('game','official',f.live,null,options);
  assert.equal(restored.status,'restored'); assert.equal(f.read(),'original'); assert.ok(before-prior>=9,'includes nested safety snapshot and restore checks');
});
function nativeOperations(f, cloudSaves, hooks = {}) {
  const executable = path.join(f.root,'swars.exe'); fs.writeFileSync(executable,'synthetic');
  const native = { platform:'win32', executable, cwd:f.root, args:[], appData:f.root };
  const rule = { version:'0.3.8.3283', platform:'win32', executableSha256:require('node:crypto').createHash('sha256').update('synthetic').digest('hex') };
  const context = { platform:'win32', executable, nativeSaveLaunch:native,
    fixes:{ saves:{ win32:{ verified:'Synthetic', path:{ directory:{ requires:'syndwars-root',path:rule },files:['*.sav'] } } } } };
  return require('./saveOperations').createSaveOperations({ saveData:f.sd, cloudSaves, contextFor:()=>context,
    loadSettings:()=>({launcherToken:'synthetic'}), saveSettings:()=>hooks.saved?.(), assertNativeSaveClosed:()=>{},
    beforeNativeSaveCheck:async()=>{ await tick(); await hooks.probe?.(); },
    nativeSaveDependencies:{ readSyndwarsRegistry:async()=>{ await tick(); return hooks.registry?.() || {hkcu:'missing',hklm:'missing'}; } },
  });
}
function nativeFixture(t) {
  const f=fixture(t); f.live=path.join(f.root,'qdata','savegame'); fs.mkdirSync(f.live,{recursive:true});
  fs.writeFileSync(path.join(f.live,'slot.sav'),'original');
  f.read=()=>fs.readFileSync(path.join(f.live,'slot.sav'),'utf8'); return f;
}
test('integrated native async registry preflight rejects a changed root during real cloud restore staging',async t=>{
  const f=nativeFixture(t), c=cloudFixture(t,f); let staged=false;
  const ops=nativeOperations(f,c.cloud,{registry:()=>staged?{hkcu:'found:12:'+'a'.repeat(64),hklm:null}:{hkcu:'missing',hklm:'missing'}});
  await ops.upload('syndicate-wars','syndwarsfx');
  fs.writeFileSync(path.join(f.live,'slot.sav'),'keep live');
  const copy=fsp.copyFile;
  t.mock.method(fsp,'copyFile',async(from,to,...rest)=>{const result=await copy(from,to,...rest);if(to.includes('pb-filter-stage-'))staged=true;return result;});
  await assert.rejects(ops.download('syndicate-wars','syndwarsfx'),{code:'SAVE_ROOT_CHANGED'});
  assert.equal(staged,true); assert.equal(f.read(),'keep live');
});
test('integrated markSynced waits for final native preflight and does not save settings on rejection',async t=>{
  const f=nativeFixture(t), gate=deferred(),entered=deferred(); let uploaded=false,writes=0;
  const ops=nativeOperations(f,{upload:async()=>{uploaded=true;return {status:'uploaded'};}},{
    probe:async()=>{if(uploaded){entered.resolve();await gate.promise;}},saved:()=>writes++,
  });
  const pending=ops.upload('syndicate-wars','syndwarsfx'); const rejected=assert.rejects(pending,/late process/);
  await entered.promise; await tick(); assert.equal(writes,0);
  gate.reject(Error('late process'));await rejected;assert.equal(writes,0);
});
test('prelaunch native binding retains its async registry refresh for after-play checks',async t=>{
  const f=nativeFixture(t);let changed=false;
  const ops=nativeOperations(f,{}, {registry:()=>changed?{hkcu:'found:12:'+'a'.repeat(64),hklm:null}:{hkcu:'missing',hklm:'missing'}});
  await ops.captureLaunch('syndicate-wars','syndwarsfx'); changed=true;
  await assert.rejects(ops.afterPlay('syndicate-wars','syndwarsfx'),{code:'SAVE_ROOT_CHANGED'});
  assert.equal(fs.existsSync(path.join(f.root,'history')),false);
});
