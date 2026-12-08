'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createSaveData}=require('../../../launcher/services/SaveData');
const locations=require('../../../launcher/services/saveLocations');
const {mergeFixes}=require('../../../launcher/services/launchFixes/catalogFixes');
const wave=require('./cloud-testing-ready-TR-E.json');
const field='launcherInstall.fixes';
const browserOnly=['battle-drones','bigboard','property-rush','zeldamon','no-one-lives-forever-browser'];
const write=(root,name,value)=>{const f=path.join(root,name);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,value);};
test('only five authenticated installed routes receive dotted save-only policies',()=>{
 assert.equal(wave.operations.length,5);
 const inventory=require('./cloud-testing-ready-inventory.json');
 for(const op of wave.operations){
  assert.equal(op.kind,'game');assert.deepEqual(op.expected,{[field]:null});
  assert.deepEqual(Object.keys(op.set),[field]);assert.deepEqual(Object.keys(op.set[field]),['saves']);
  assert.equal(inventory.games.find(g=>g.slug===op.key).expectedFixes,null);
  assert.ok(!browserOnly.includes(op.key));
 }
 assert.equal(new Set(wave.operations.map(o=>o.key)).size,5);
});
for(const op of wave.operations){
 const fixes=op.set[field];
 if(fixes.saves===false){
  test(`${op.key}: explicit policy rejects a fabricated local progression root`,()=>{
   for(const platform of ['win32','darwin','linux'])assert.equal(locations.saveDirFor(op.key,{platform,fixes:mergeFixes({saves:{path:'C:/unrelated',verified:'fixture'}},fixes)}),null);
  });continue;
 }
 for(const [platform,profile] of Object.entries(fixes.saves))test(`${op.key}/${platform}: actual SaveData roundtrip, safety undo and exclusions`,async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pb-tr-e-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const home=path.join(temp,'home'),exeDir=path.join(temp,'game');
  const ctx={platform,home,exeDir,executable:path.join(exeDir,platform==='win32'?'game.exe':'game'),appData:path.join(home,'AppData','Roaming'),localAppData:path.join(home,'AppData','Local'),xdgConfigHome:path.join(temp,'custom-config'),xdgDataHome:path.join(temp,'custom-data'),fixes};
  const unity=op.key==='unmech3';
  const expected=unity
   ? platform==='win32'?path.join(home,'AppData/LocalLow/Mech3org/UnMech3'):platform==='darwin'?path.join(home,'Library/Application Support/Mech3org/UnMech3'):path.join(ctx.xdgConfigHome,'unity3d/Mech3org/UnMech3')
   : platform==='win32'?path.join(ctx.appData,'Godot/app_userdata/HyperDisc Arena'):platform==='darwin'?path.join(home,'Library/Application Support/Godot/app_userdata/HyperDisc Arena'):path.join(ctx.xdgDataHome,'godot/app_userdata/HyperDisc Arena');
  const dir=locations.saveDirFor(op.key,ctx);assert.equal(dir,expected);
  const payloads=unity?{'campaignProfile.json':JSON.stringify({fileName:'campaignProfile.json',pilotName:'Synthetic pilot',salvages:[{factionIndex:0,entriesRaw:[],userMechList:[],userMechListFun:[],battleValue:1,cBills:100}]})}:{'story.cfg':'[story]\nfighter=0\nround=2\norder=[0,1,2]\n','league.cfg':'[league]\nwins=2\n','tutorial.cfg':'[tutorial]\nversion=2\nnext_lesson=3\n'};
  assert.deepEqual(profile.path.files,Object.keys(payloads));
  const excluded=unity?['unMech3Settings.json','keymaps.json','onlineProfile.json','lastsession.json','account.token','cache/data','nested/campaignProfile.json']:['settings.cfg','controls.cfg','playbound.cfg','account.token','mixtape.cfg','mixtape_cache/audio','nested/story.cfg'];
  for(const [name,data] of Object.entries(payloads))write(dir,name,data);
  for(const name of excluded)write(dir,name,'local before '+name);
  const other=path.join(temp,'other-edition');write(other,'progress.dat','other edition untouched');
  const sd=createSaveData({snapshotRoot:path.join(temp,'snapshots')}),options={filter:profile.path};
  const snap=await sd.snapshot(op.key,'base',dir,options);assert.equal(snap.status,'captured');assert.equal(snap.files,Object.keys(payloads).length);
  for(const name of Object.keys(payloads))write(dir,name,'new progress '+name);
  for(const name of excluded)write(dir,name,'changed local '+name);
  const restored=await sd.restore(op.key,'base',dir,snap.id,options);
  for(const [name,data] of Object.entries(payloads))assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),data);
  for(const name of excluded)assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'changed local '+name);
  assert.equal(fs.readFileSync(path.join(other,'progress.dat'),'utf8'),'other edition untouched');
  assert.ok(restored.safetySnapshot);await sd.restore(op.key,'base',dir,restored.safetySnapshot,options);
  for(const name of Object.keys(payloads))assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'new progress '+name);
  for(const name of excluded)assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'changed local '+name);
  assert.equal(locations.saveDirFor(op.key,{...ctx,fixes:mergeFixes(fixes,{saves:false})}),null);
  if(platform!=='win32'){
   assert.equal(locations.saveDirFor(op.key,{...ctx,executable:path.join(exeDir,'game.exe')}),null);
   assert.equal(locations.saveDirFor(op.key,{...ctx,executable:undefined}),null);
   assert.equal(profile.path.directory.requires,'native-runtime');
  }
  if(platform==='linux'){
   const xdg=unity?'xdgConfigHome':'xdgDataHome';
   assert.equal(locations.saveDirFor(op.key,{...ctx,[xdg]:'relative-root'}),null);
   const defaultDir=locations.saveDirFor(op.key,{...ctx,[xdg]:''});
   assert.equal(defaultDir,unity?path.join(home,'.config/unity3d/Mech3org/UnMech3'):path.join(home,'.local/share/godot/app_userdata/HyperDisc Arena'));
  }
  assert.match(profile.verified,/not gameplay tested/);assert.ok(profile.notice.length<=300);
 });
}
