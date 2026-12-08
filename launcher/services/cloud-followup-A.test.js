'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const wave=require('../../platform/scripts/catalog-waves/cloud-followup-A.json');
const live=require('../../platform/scripts/catalog-waves/cloud-testing-ready-TR-A.json');
const evidence=require('../../platform/scripts/catalog-waves/cloud-followup-A.research.json');
const {createSaveData}=require('./SaveData');
const locations=require('./saveLocations');
const {selectedFiles}=require('./filteredSaves');
const {mergeFixes}=require('./launchFixes/catalogFixes');
const field='installConfig.playbound_installer.fixes';
const op=wave.operations[0]; const fixes=op.set[field];
test('one exact save-only guard against live TR-A; all six outcomes carry new evidence',()=>{
 assert.equal(wave.operations.length,1);
 assert.equal(op.key,'wing-commander-35th-anniversary-edition/wing-commander-rtx');
 assert.equal(op.kind,'edition'); assert.deepEqual(Object.keys(op.set),[field]);
 assert.deepEqual(op.expected,live.operations.find(x=>x.key===op.key).set);
 assert.deepEqual(op.expected[field],{saves:false}); assert.deepEqual(Object.keys(fixes),['saves']);
 assert.equal(evidence.outcomes.length,6);
 for(const outcome of evidence.outcomes){assert.ok(outcome.sources.length);for(const id of outcome.sources)assert.match(evidence.sources[id].url,/^https:\/\//);}
 assert.deepEqual(fixes.saves.win32.path.files,['SAVEGAME.WLD']);
 assert.match(fixes.saves.win32.verified,/not gameplay tested/);
 assert.ok(fixes.saves.win32.path.notice.length<=300);
 const base=live.operations.find(x=>x.key===op.key.split('/')[0]).set['launcherInstall.fixes'];
 assert.deepEqual(mergeFixes(base,fixes).saves,fixes.saves);
});
for(const launchFrom of ['wrapper','bin'])test(`RTX ${launchFrom}: exact imported payload, safety undo, original owned base untouched`,async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'pb-followup-a-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const pkg=path.join(root,'edition');const bin=path.join(pkg,'bin'); await fs.mkdir(bin,{recursive:true});
 const ctx={platform:'win32',fixes,exeDir:launchFrom==='wrapper'?pkg:bin,installDir:path.join(root,'wrong-recorded-install'),executable:path.join(launchFrom==='wrapper'?pkg:bin,launchFrom==='wrapper'?'Play Wing Commander RTX.exe':'wc1-rtx.exe')};
 assert.equal(locations.saveDirFor(op.key,ctx),null,'missing marker fails closed');
 await fs.writeFile(path.join(bin,'wc1-rtx.exe'),'synthetic static marker');
 const dir=locations.saveDirFor(op.key,ctx);assert.equal(dir,path.join(pkg,'data/WC1/GAMEDAT'));
 const fixture=evidence.syntheticFixtures[0]; const filter=locations.policyFor(op.key,ctx).filter;
 for(const name of [...fixture.positive,...fixture.negative]){await fs.mkdir(path.dirname(path.join(dir,name)),{recursive:true});await fs.writeFile(path.join(dir,name),fixture.positive.includes(name)?'campaign-before':'excluded local data');}
 const owned=path.join(root,'owned-base','GAMEDAT','SAVEGAME.WLD');await fs.mkdir(path.dirname(owned),{recursive:true});await fs.writeFile(owned,'owned base untouched');
 assert.deepEqual(await selectedFiles(dir,filter),['SAVEGAME.WLD']);
 const sd=createSaveData({snapshotRoot:path.join(root,'snapshots')});const game=op.key.split('/')[0],edition='wing-commander-rtx';
 const snap=await sd.snapshot(game,edition,dir,{filter});assert.equal(snap.status,'captured');assert.equal(snap.files,1);
 await fs.writeFile(path.join(dir,'SAVEGAME.WLD'),'campaign-after');
 const restored=await sd.restore(game,edition,dir,snap.id,{filter});assert.ok(restored.safetySnapshot);
 assert.equal(await fs.readFile(path.join(dir,'SAVEGAME.WLD'),'utf8'),'campaign-before');
 for(const name of fixture.negative)assert.equal(await fs.readFile(path.join(dir,name),'utf8'),'excluded local data');
 assert.equal(await fs.readFile(owned,'utf8'),'owned base untouched');
 assert.deepEqual(await sd.list(game,'official'),[]);
 await sd.restore(game,edition,dir,restored.safetySnapshot,{filter});assert.equal(await fs.readFile(path.join(dir,'SAVEGAME.WLD'),'utf8'),'campaign-after');
 for(const platform of ['linux','darwin'])assert.equal(locations.saveDirFor(op.key,{...ctx,platform}),null);
 assert.equal(locations.saveDirFor(op.key,{...ctx,fixes:op.expected[field]}),null);
 assert.equal(locations.saveDirFor(op.key,{...ctx,exeDir:undefined}),null);
});
test('unresolved routes retain live false and are not silently enabled by follow-up',()=>{
 for(const outcome of evidence.outcomes.filter(x=>x.status!=='prepared-recipe')){
  const policy=live.operations.find(x=>x.key===outcome.key);assert.ok(policy);
  assert.equal(Object.values(policy.set)[0].saves,false);
  assert.equal(wave.operations.some(x=>x.key===outcome.key),false);
 }
});
