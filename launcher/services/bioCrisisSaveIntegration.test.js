'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const vm=require('node:vm');
const crypto=require('node:crypto');
const {createRequire}=require('node:module');
const {createSaveData}=require('./SaveData');
const pin=require('./bioCrisisSaveRoot');
const SLUG='resident-evil', EDITION='bio-crisis';
const inventedBinary=Buffer.alloc(pin.EXECUTABLE_BYTES,0x42);
const inventedDigest=crypto.createHash('sha256').update(inventedBinary).digest('hex');
function loadIsolated(name, overrides={}) {
 const filename=path.join(__dirname,name+'.js'), localRequire=createRequire(filename), module={exports:{}};
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),{
  module,exports:module.exports,Buffer,process,
  require:name=>Object.hasOwn(overrides,name)?overrides[name]:localRequire(name),
 },{filename});
 return module.exports;
}
function isolatedOperations() {
 // Replace only the digest of invented fixture bytes, not the production pin,
 // dispatch code, resolver implementation, filesystem or SaveOperations logic.
 const fixtureCrypto={...crypto,createHash(...args){
  const h=crypto.createHash(...args),digest=h.digest.bind(h);
  h.digest=encoding=>{const value=digest(encoding);return value===inventedDigest?pin.EXECUTABLE_SHA256:value;};return h;
 }};
 const resolver=loadIsolated('bioCrisisSaveRoot',{'node:crypto':fixtureCrypto});let binds=0;
 const dispatcher=loadIsolated('nativeSaveRoots',{'./bioCrisisSaveRoot':{
  ...resolver,bindBioCrisisSaveRoot(...args){binds++;return resolver.bindBioCrisisSaveRoot(...args);},
 }});
 const operations=loadIsolated('saveOperations',{'./nativeSaveRoots':dispatcher});
 return {...operations,bindCount:()=>binds};
}
async function fixture(t) {
 const root=await fsp.mkdtemp(path.join(os.tmpdir(),'pb-bio-ops-'));t.after(()=>fsp.rm(root,{recursive:true,force:true}));
 const exeDir=path.join(root,'game'),cwd=path.join(root,'launch-cwd');await fsp.mkdir(exeDir);await fsp.mkdir(cwd);
 const executable=path.join(exeDir,'residentevil.exe');await fsp.writeFile(executable,inventedBinary);
 const config=path.join(exeDir,'config.ini'),dir=path.join(exeDir,'SAVE');await fsp.mkdir(dir);
 const ini=(extra='')=>'[Assets]\nPath=\n[Save]\nPath=\n'+extra;
 await fsp.writeFile(config,ini('[Display]\nWidth=800\n[Player]\nPlayCount=0\nClearCount=0\n'));
 const names=['savedat1.dat','savedat100.dat','sbattle.dat','clears.dat'];
 for(const name of names)await fsp.writeFile(path.join(dir,name),'preplay');
 await fsp.writeFile(path.join(dir,'settings.ini'),'local settings before');await fsp.writeFile(path.join(dir,'auth.token'),'local-only fixture');
 const context={platform:'win32',executable,exeDir,installDir:exeDir,
  nativeSaveLaunch:{platform:'win32',executable,cwd,args:[]},
  fixes:{saves:{win32:{verified:'Synthetic integration; not gameplay tested.',path:{directory:{requires:'bio-crisis-save-root'},files:['savedat*.dat','sbattle.dat','clears.dat']}},darwin:false,linux:false}}};
 const data=createSaveData({snapshotRoot:path.join(root,'snapshots')});let running=false,restoreHook=null,closedChecks=0;
 const isolated=isolatedOperations();
 const ops=isolated.createSaveOperations({
  saveData:{...data,restore(...args){restoreHook?.();return data.restore(...args);}},cloudSaves:{},
  contextFor:()=>context,loadSettings:()=>({}),saveSettings:()=>{},
  assertNativeSaveClosed(){closedChecks++;if(running)throw new Error('game is running');},
 });
 return {root,config,dir,names,ini,context,data,ops,bindCount:isolated.bindCount,closedChecks:()=>closedChecks,
  running:value=>{running=value;},onRestore:hook=>{restoreHook=hook;}};
}
test('captureLaunch -> settings-only exit -> afterPlay -> restore/undo uses real native dispatcher and preserves settings',async t=>{
 const f=await fixture(t);await f.ops.captureLaunch(SLUG,EDITION);assert.equal(f.bindCount(),1);
 f.running(true);
 const exitConfig=f.ini('[Display]\nWidth=1920\n[Player]\nPlayCount=4\nClearCount=2\n[Input]\nKeyDef=00112233\n');
 // Atomic rewrite models an exit-time settings writer without replacing the
 // game/package directories retained by the binding.
 await fsp.writeFile(f.config+'.new',exitConfig);await fsp.rename(f.config+'.new',f.config);
 for(const name of f.names)await fsp.writeFile(path.join(f.dir,name),'after-play progress');
 await fsp.writeFile(path.join(f.dir,'settings.ini'),'latest local settings');f.running(false);
 const snap=await f.ops.afterPlay(SLUG,EDITION);assert.equal(snap.status,'captured');assert.equal(snap.files,4);
 assert.equal(f.bindCount(),1,'afterPlay must retain the prelaunch binding');assert.ok(f.closedChecks()>3);
 for(const name of ['settings.ini','auth.token'])await assert.rejects(fsp.access(path.join(snap.dir,name)),{code:'ENOENT'});
 const manualConfig=exitConfig.replace('Width=1920','Width=2560');await fsp.writeFile(f.config,manualConfig);
 for(const name of f.names)await fsp.writeFile(path.join(f.dir,name),'newer progress');
 const result=await f.ops.restore(SLUG,EDITION,snap.id);assert.ok(result.safetySnapshot);
 for(const name of f.names)assert.equal(await fsp.readFile(path.join(f.dir,name),'utf8'),'after-play progress');
 assert.equal(await fsp.readFile(f.config,'utf8'),manualConfig);assert.equal(await fsp.readFile(path.join(f.dir,'settings.ini'),'utf8'),'latest local settings');assert.equal(await fsp.readFile(path.join(f.dir,'auth.token'),'utf8'),'local-only fixture');
 await f.ops.restore(SLUG,EDITION,result.safetySnapshot);
 assert.equal(await fsp.readFile(path.join(f.dir,'savedat1.dat'),'utf8'),'newer progress');assert.equal(await fsp.readFile(f.config,'utf8'),manualConfig);
 assert.deepEqual(await f.data.list(SLUG,'official'),[]);
});
test('afterPlay rejects Assets and Save redirection instead of recapturing the changed root',async t=>{
 for(const setting of ['Assets','Save']){
  const f=await fixture(t);await f.ops.captureLaunch(SLUG,EDITION);assert.equal(f.bindCount(),1);f.running(true);
  const redirected=path.join(f.root,'redirected');await fsp.mkdir(redirected);await fsp.writeFile(path.join(redirected,'savedat1.dat'),'unrelated progress');
  await fsp.writeFile(f.config,`[Assets]\nPath=${setting==='Assets'?redirected:''}\n[Save]\nPath=${setting==='Save'?redirected:''}\n[Player]\nPlayCount=1\n`);f.running(false);
  await assert.rejects(f.ops.afterPlay(SLUG,EDITION),/CONTEXT_CHANGED/);assert.equal(f.bindCount(),1);
  assert.deepEqual(await f.data.list(SLUG,EDITION),[]);assert.equal(await fsp.readFile(path.join(redirected,'savedat1.dat'),'utf8'),'unrelated progress');
  assert.equal(await fsp.readFile(path.join(f.dir,'savedat1.dat'),'utf8'),'preplay');
 }
});
test('SaveOperations forwards the synchronous guard into restore and rejects a root change before mutation',async t=>{
 const f=await fixture(t);await f.ops.captureLaunch(SLUG,EDITION);const snap=await f.ops.afterPlay(SLUG,EDITION);
 await fsp.writeFile(path.join(f.dir,'savedat1.dat'),'keep current');
 f.onRestore(()=>fs.writeFileSync(f.config,'[Save]\nPath=redirected\n'));
 await assert.rejects(f.ops.restore(SLUG,EDITION,snap.id),/CONTEXT_CHANGED/);
 assert.equal(await fsp.readFile(path.join(f.dir,'savedat1.dat'),'utf8'),'keep current');await assert.rejects(fsp.access(path.join(path.dirname(f.dir),'redirected')),{code:'ENOENT'});
});
test('retained after-play binding still requires game closed and an original capture',async t=>{
 const f=await fixture(t);await assert.rejects(f.ops.afterPlay(SLUG,EDITION),/not captured/);
 await f.ops.captureLaunch(SLUG,EDITION);f.running(true);await assert.rejects(f.ops.afterPlay(SLUG,EDITION),/game is running|CONTEXT_CHANGED/);assert.deepEqual(await f.data.list(SLUG,EDITION),[]);
});
