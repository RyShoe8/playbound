'use strict';
const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const fsp=require('node:fs/promises'); const path=require('node:path');const os=require('node:os');const crypto=require('node:crypto');const vm=require('node:vm');
const production=require('./bioCrisisSaveRoot');const {createSaveData}=require('./SaveData');
const source=fs.readFileSync(path.join(__dirname,'bioCrisisSaveRoot.js'),'utf8');
const bytes=Buffer.alloc(production.EXECUTABLE_BYTES,0x42);const fixtureHash=crypto.createHash('sha256').update(bytes).digest('hex');
// No real game dependency or production hash bypass. The VM replaces only the
// hash of these invented bytes; altered bytes still fail the production pin.
function isolated(fsImpl=fs){const m={exports:{}};const hashCrypto={...crypto,createHash(...args){const h=crypto.createHash(...args),digest=h.digest.bind(h);h.digest=(encoding)=>{const got=digest(encoding);return got===fixtureHash?production.EXECUTABLE_SHA256:got;};return h;}};
 vm.runInNewContext(source,{module:m,exports:m.exports,Buffer,process,require:n=>n==='node:fs'?fsImpl:n==='node:crypto'?hashCrypto:require(n)},{filename:'bioCrisisSaveRoot.js'});return m.exports;}
async function fixture(t,ini='[Assets]\nPath=\n[Save]\nPath=\n'){
 const root=await fsp.mkdtemp(path.join(os.tmpdir(),'pb-bio-'));t.after(()=>fsp.rm(root,{recursive:true,force:true}));
 const exeDir=path.join(root,'game'),cwd=path.join(root,'cwd','nested');await fsp.mkdir(exeDir,{recursive:true});await fsp.mkdir(cwd,{recursive:true});
 const executable=path.join(exeDir,'residentevil.exe');await fsp.writeFile(executable,bytes);if(ini!==null)await fsp.writeFile(path.join(exeDir,'config.ini'),ini);
 return {root,exeDir,cwd,executable,input:{platform:'win32',executable,cwd,args:[]}};
}
test('production executable pin cannot be supplied or bypassed by caller',async t=>{const f=await fixture(t);assert.equal(production.resolveBioCrisisSaveRoot({...f.input,sha256:production.EXECUTABLE_SHA256}).reason,'UNVERIFIED_EXECUTABLE');});
test('adjacent config wins over cwd; default SAVE and synchronous recheck',async t=>{
 const f=await fixture(t);await fsp.writeFile(path.join(f.cwd,'config.ini'),'[Save]\nPath=wrong\n');
 const b=isolated().resolveBioCrisisSaveRoot(f.input);assert.equal(b.ok,true);assert.equal(b.directory,path.join(f.exeDir,'SAVE'));assert.equal(b.assertCurrent(),undefined);assert.equal(b.configPath,path.join(f.exeDir,'config.ini'));
});
for(const level of [0,1,2])test(`actual cwd fallback level ${level}, relative Save still anchored to executable`,async t=>{
 const f=await fixture(t,null);const loc=path.resolve(f.cwd,...Array(level).fill('..'),'config.ini');await fsp.writeFile(loc,'[Save]\nPath=chosen\n');
 const b=isolated().resolveBioCrisisSaveRoot(f.input);assert.equal(b.ok,true);assert.equal(b.configPath,loc);assert.equal(b.directory,path.join(f.exeDir,'chosen'));
 await fsp.writeFile(path.join(f.exeDir,'config.ini'),'[Save]\nPath=other\n');assert.throws(()=>b.assertCurrent(),/CONTEXT_CHANGED/);
});
test('missing all configs uses executable default but new higher-priority config invalidates binding',async t=>{
 const f=await fixture(t,null);const b=isolated().resolveBioCrisisSaveRoot(f.input);assert.equal(b.ok,true);assert.equal(b.directory,path.join(f.exeDir,'SAVE'));
 await fsp.writeFile(path.join(f.cwd,'config.ini'),'[Save]\nPath=changed\n');assert.throws(()=>b.assertCurrent(),/CONTEXT_CHANGED/);
});
for(const mode of ['relative-assets','absolute-assets','relative-save','absolute-save'])test(mode,async t=>{
 const f=await fixture(t);const outside=path.join(f.root,'outside');const assets=mode==='absolute-assets'?outside:'assets';const save=mode==='relative-save'?'slots':mode==='absolute-save'?outside:'';
 await fsp.writeFile(path.join(f.exeDir,'config.ini'),`[Assets]\nPath=${assets}\n[Save]\nPath=${save}\n`);
 const b=isolated().resolveBioCrisisSaveRoot(f.input);assert.equal(b.ok,true);
 const expected=mode==='absolute-save'?outside:mode==='relative-save'?path.join(f.exeDir,'slots'):path.join(mode==='absolute-assets'?outside:path.join(f.exeDir,'assets'),'SAVE');assert.equal(b.directory,expected);
});
test('invalid launch, unknown binary and unsafe/ambiguous INI fail closed',async t=>{
 const f=await fixture(t);const mod=isolated();
 for(const patch of [{platform:'linux'},{platform:'darwin'},{args:undefined},{args:['--config=x']},{cwd:'relative'}])assert.equal(mod.resolveBioCrisisSaveRoot({...f.input,...patch}).ok,false);
 for(const text of ['[Save]\nPath=a\nPath=b\n','[Save]\nPath=a\n[Save]\nPath=b\n','[save]\nPath=a\n','[Save]\npath=a\n','[Save]\nPath=../escape\n','[Save]\nPath=C:relative\n','[Save]\nPath=\\rooted\n','[Save]\nPath=\\\\server\\share\n','[Save]\nPath=slots:stream\n','[Save]\nPath="slots"\n','[Save]\nPath=slots ; comment\n','[Save]\nPath=%APPDATA%\n','[Save]\nPath=CON\n','\ufeff[Save]\nPath=slots\n','[Save]\nPath=a\0b\n','x'.repeat(1024)]){
  await fsp.writeFile(path.join(f.exeDir,'config.ini'),text);assert.equal(mod.resolveBioCrisisSaveRoot(f.input).ok,false,JSON.stringify(text));
 }
});
test('path-changing config edits/replacement, executable edits and directory replacement invalidate',async t=>{
 for(const change of ['config','replace','executable','directory']){
  const f=await fixture(t);await fsp.mkdir(path.join(f.exeDir,'SAVE'));const b=isolated().resolveBioCrisisSaveRoot(f.input);assert.equal(b.ok,true);
  if(change==='config')await fsp.writeFile(path.join(f.exeDir,'config.ini'),'[Save]\nPath=redirected\n');
  if(change==='replace'){await fsp.rename(path.join(f.exeDir,'config.ini'),path.join(f.exeDir,'old.ini'));await fsp.writeFile(path.join(f.exeDir,'config.ini'),'[Save]\nPath=redirected\n');}
  if(change==='executable'){const fd=fs.openSync(f.executable,'r+');try{fs.writeSync(fd,Buffer.from('X'),0,1,0);}finally{fs.closeSync(fd);}}
  if(change==='directory'){await fsp.rename(path.join(f.exeDir,'SAVE'),path.join(f.exeDir,'old-save'));await fsp.mkdir(path.join(f.exeDir,'SAVE'));}
  assert.throws(()=>b.assertCurrent(),/CONTEXT_CHANGED/);
 }
});
test('linked config/root rejected and root swap caught',async t=>{
 const f=await fixture(t);const target=path.join(f.root,'target');await fsp.mkdir(target);const save=path.join(f.exeDir,'SAVE');
 await fsp.symlink(target,save,process.platform==='win32'?'junction':'dir');assert.equal(isolated().resolveBioCrisisSaveRoot(f.input).ok,false);
 await fsp.unlink(save);await fsp.mkdir(save);const b=isolated().resolveBioCrisisSaveRoot(f.input);assert.equal(b.ok,true);await fsp.rmdir(save);await fsp.symlink(target,save,process.platform==='win32'?'junction':'dir');assert.throws(()=>b.assertCurrent(),/CONTEXT_CHANGED/);
});
test('bounded read catches in-read rewrite and always closes descriptors on error',async t=>{
 const f=await fixture(t);const config=path.join(f.exeDir,'config.ini');const opened=new Map();let closed=0,mutated=false;
 const proxy={...fs,openSync(file,...args){const fd=fs.openSync(file,...args);opened.set(fd,file);return fd;},closeSync(fd){opened.delete(fd);closed++;return fs.closeSync(fd);},readSync(fd,...args){const n=fs.readSync(fd,...args);if(opened.get(fd)===config&&!mutated){mutated=true;fs.appendFileSync(config,'# rewritten during read\n');}return n;}};
 assert.equal(isolated(proxy).resolveBioCrisisSaveRoot(f.input).ok,false);assert.equal(opened.size,0);assert.ok(closed>=2);
 const throwing={...proxy,readSync(){throw new Error('injected I/O failure');}};assert.equal(isolated(throwing).resolveBioCrisisSaveRoot(f.input).ok,false);assert.equal(opened.size,0);
});
test('synthetic real SaveData exact family restore and undo with synchronous guard',async t=>{
 const f=await fixture(t);const b=isolated().resolveBioCrisisSaveRoot(f.input);assert.equal(b.ok,true);await fsp.mkdir(b.directory);
 const names=['savedat1.dat','savedat100.dat','sbattle.dat','clears.dat'];const excluded=['config.ini','account.token','nested/savedat1.dat'];
 for(const name of [...names,...excluded]){await fsp.mkdir(path.dirname(path.join(b.directory,name)),{recursive:true});await fsp.writeFile(path.join(b.directory,name),names.includes(name)?'progress-before':'excluded');}
 const filter={directory:{requires:'bio-crisis-save-root'},files:[...b.files]};const options={filter,assertCurrent:b.assertCurrent};
 const sd=createSaveData({snapshotRoot:path.join(f.root,'snapshots')});const snap=await sd.snapshot('resident-evil','bio-crisis',b.directory,options);assert.equal(snap.files,4);
 for(const name of names)await fsp.writeFile(path.join(b.directory,name),'progress-after');const restored=await sd.restore('resident-evil','bio-crisis',b.directory,snap.id,options);
 for(const name of names)assert.equal(await fsp.readFile(path.join(b.directory,name),'utf8'),'progress-before');
 for(const name of excluded)assert.equal(await fsp.readFile(path.join(b.directory,name),'utf8'),'excluded');
 await sd.restore('resident-evil','bio-crisis',b.directory,restored.safetySnapshot,options);assert.equal(await fsp.readFile(path.join(b.directory,'savedat1.dat'),'utf8'),'progress-after');
 await fsp.writeFile(path.join(f.exeDir,'config.ini'),'[Save]\nPath=redirected\n');await assert.rejects(sd.restore('resident-evil','bio-crisis',b.directory,snap.id,options),/CONTEXT_CHANGED/);
});
test('parent binding callback rechecks gameClosed and live executable/cwd/args at every boundary',async t=>{
 const f=await fixture(t);let current={...f.input,gameClosed:true},calls=0;
 const mod=isolated(),rule={requires:'bio-crisis-save-root'};
 const b=mod.bindBioCrisisSaveRoot(rule,()=>{calls++;return current;});assert.ok(b);assert.equal(b.directory,path.join(f.exeDir,'SAVE'));assert.equal(b.assertCurrent(),undefined);assert.ok(calls>=3);
 for(const patch of [{gameClosed:false},{gameClosed:undefined},{cwd:f.exeDir},{executable:path.join(f.exeDir,'other.exe')},{args:['-x']},{platform:'linux'}]){
  current={...f.input,gameClosed:true,...patch};assert.throws(()=>b.assertCurrent(),/CONTEXT_CHANGED/);
 }
 assert.equal(mod.bindBioCrisisSaveRoot(rule,()=>({...f.input,gameClosed:false})),null);
 assert.equal(mod.bindBioCrisisSaveRoot({...rule,sha256:production.EXECUTABLE_SHA256},()=>({...f.input,gameClosed:true})),null);
});
test('binary hashed once per binding; repeated boundary checks only read bounded config',async t=>{
 const f=await fixture(t);let binaryReads=0;const opened=new Map();const proxy={...fs,openSync(file,...args){const fd=fs.openSync(file,...args);opened.set(fd,file);return fd;},closeSync(fd){opened.delete(fd);return fs.closeSync(fd);},readSync(fd,...args){if(opened.get(fd)===f.executable)binaryReads++;return fs.readSync(fd,...args);}};
 const b=isolated(proxy).bindBioCrisisSaveRoot({requires:'bio-crisis-save-root'},()=>({...f.input,gameClosed:true}));assert.ok(b);const initial=binaryReads;assert.ok(initial>1);for(let i=0;i<8;i++)b.assertCurrent();assert.equal(binaryReads,initial);assert.equal(opened.size,0);
});
test('binding live closed-state callback aborts a real SaveData restore before mutation',async t=>{
 const f=await fixture(t);let closed=true;const b=isolated().bindBioCrisisSaveRoot({requires:'bio-crisis-save-root'},()=>({...f.input,gameClosed:closed}));assert.ok(b);
 await fsp.mkdir(b.directory);const file=path.join(b.directory,'savedat1.dat');await fsp.writeFile(file,'before');const sd=createSaveData({snapshotRoot:path.join(f.root,'snapshots')});const options={filter:b.filter,assertCurrent:b.assertCurrent};const snap=await sd.snapshot('resident-evil','bio-crisis',b.directory,options);
 await fsp.writeFile(file,'after');closed=false;await assert.rejects(sd.restore('resident-evil','bio-crisis',b.directory,snap.id,options),/CONTEXT_CHANGED/);assert.equal(await fsp.readFile(file,'utf8'),'after');
});
test('oversized config and atomic replacement while open fail closed',async t=>{
 const f=await fixture(t);const config=path.join(f.exeDir,'config.ini');await fsp.writeFile(config,'#'.repeat(production.MAX_CONFIG_BYTES+1));assert.equal(isolated().resolveBioCrisisSaveRoot(f.input).reason,'FILE_LIMIT');
 await fsp.writeFile(config,'#\n'.repeat(513));assert.equal(isolated().resolveBioCrisisSaveRoot(f.input).reason,'CONFIG_LIMIT');
 await fsp.writeFile(config,'[Save]\nPath=\n');const opened=new Map();let replaced=false;
 const proxy={...fs,openSync(file,...args){const fd=fs.openSync(file,...args);opened.set(fd,file);return fd;},closeSync(fd){opened.delete(fd);return fs.closeSync(fd);},readSync(fd,...args){const n=fs.readSync(fd,...args);if(opened.get(fd)===config&&!replaced){replaced=true;fs.renameSync(config,config+'.old');fs.writeFileSync(config,'[Save]\nPath=\n');}return n;}};
 assert.equal(isolated(proxy).resolveBioCrisisSaveRoot(f.input).ok,false);assert.equal(opened.size,0);
});
test('deferred recipe stays pinned to live opt-out and exact fixed filter contract',()=>{
 const candidates=['cloud-followup-A-bio.json','cloud-followup-A-bio.deferred.json'].map(name=>path.join(__dirname,'../../platform/scripts/catalog-waves',name)).filter(name=>fs.existsSync(name));assert.equal(candidates.length,1,'one canonical BioCrisis wave');const wave=JSON.parse(fs.readFileSync(candidates[0],'utf8'));const live=require('../../platform/scripts/catalog-waves/cloud-testing-ready-TR-A.json');const op=wave.operations[0];const field='installConfig.playbound_installer.fixes';
 assert.equal(wave.operations.length,1);assert.equal(op.key,'resident-evil/bio-crisis');assert.deepEqual(op.expected,live.operations.find(x=>x.key===op.key).set);assert.deepEqual(Object.keys(op.set),[field]);assert.deepEqual(Object.keys(op.set[field]),['saves']);
 const profile=op.set[field].saves.win32;assert.deepEqual(profile.path.directory,{requires:'bio-crisis-save-root'});assert.match(profile.verified,/not gameplay tested/);assert.ok(profile.path.notice.length<=300);assert.equal(op.set[field].saves.linux,false);assert.equal(op.set[field].saves.darwin,false);
});
test('retained prelaunch binding accepts ordinary exit settings/counters, including stable atomic rewrite',async t=>{
 const f=await fixture(t,'[Assets]\nPath=assets\n[Save]\nPath=slots\n[Player]\nPlayCount=0\nClearCount=0\n[Display]\nWidth=800\n');
 let closed=true;const mod=isolated();const binding=mod.bindBioCrisisSaveRoot({requires:'bio-crisis-save-root'},()=>({...f.input,gameClosed:closed}));assert.ok(binding);
 const root=binding.directory, fingerprint=binding.fingerprint;closed=false;assert.throws(()=>binding.assertCurrent(),/CONTEXT_CHANGED/);
 const updated='; game exit\n[Assets]\nPath=assets\n[Save]\nPath=slots\n[Player]\nPlayCount=9\nClearCount=3\n[Display]\nWidth=1920\n[Input]\nKeyDef=00112233\n';
 await fsp.writeFile(path.join(f.exeDir,'config.ini'),updated);closed=true;
 assert.equal(binding.assertCurrent(),undefined);assert.equal(binding.directory,root);assert.equal(binding.fingerprint,fingerprint);
 await fsp.rename(path.join(f.exeDir,'config.ini'),path.join(f.exeDir,'before-exit.ini'));
 await fsp.writeFile(path.join(f.exeDir,'config.ini'),updated.replace('PlayCount=9','PlayCount=10'));
 assert.equal(binding.assertCurrent(),undefined);assert.equal(binding.directory,root);
 assert.equal(mod.bindBioCrisisSaveRoot({requires:'bio-crisis-save-root'},()=>({...f.input,gameClosed:true})).fingerprint,fingerprint);
 await fsp.mkdir(root,{recursive:true});await fsp.writeFile(path.join(root,'savedat1.dat'),'progress');
 const sd=createSaveData({snapshotRoot:path.join(f.root,'snapshots')});const snap=await sd.snapshot('resident-evil','bio-crisis',root,{filter:binding.filter,assertCurrent:binding.assertCurrent});assert.equal(snap.status,'captured');
 for(const ini of ['[Assets]\nPath=other-assets\n[Save]\nPath=slots\n','[Assets]\nPath=assets\n[Save]\nPath=other-slots\n']){
  await fsp.writeFile(path.join(f.exeDir,'config.ini'),ini);assert.throws(()=>binding.assertCurrent(),/CONTEXT_CHANGED/);assert.equal(binding.directory,root);
 }
});
test('same-root higher-priority config still invalidates the retained winning-candidate proof',async t=>{
 const f=await fixture(t,null);await fsp.writeFile(path.join(f.cwd,'config.ini'),'[Save]\nPath=slots\n');
 const b=isolated().bindBioCrisisSaveRoot({requires:'bio-crisis-save-root'},()=>({...f.input,gameClosed:true}));assert.ok(b);
 await fsp.writeFile(path.join(f.exeDir,'config.ini'),'[Save]\nPath=slots\n');assert.throws(()=>b.assertCurrent(),/CONTEXT_CHANGED/);
});
