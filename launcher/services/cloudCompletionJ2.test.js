"use strict";
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSaveData } = require('./SaveData');
const locations = require('./saveLocations');
const { mergeFixes } = require('./launchFixes/catalogFixes');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-J2-editions.json');
function fixes(op) { return op.set['installConfig.playbound_installer.fixes'] ?? op.set.installConfig.playbound_installer.fixes; }
function write(root, name, text) { const f = path.join(root,name); fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text); }
test('all 13 edition guards preserve every unrelated config field', () => {
 assert.equal(wave.operations.length,13);
 const dottedKeys = new Set(['shattered-pixel-dungeon/rat-king-adventure','shattered-pixel-dungeon/rkpd2','space-station-14/frontier-station']);
 assert.equal(wave.operations.filter(op=>dottedKeys.has(op.key)).length,3);
 for(const op of wave.operations) {
  if(dottedKeys.has(op.key)) {
   assert.deepEqual(op.expected,{'installConfig.playbound_installer.fixes':null});
   assert.deepEqual(Object.keys(op.set),['installConfig.playbound_installer.fixes']);
   assert.deepEqual(Object.keys(fixes(op)),['saves']);
   continue;
  }
  const next=structuredClone(op.set.installConfig), old=op.expected.installConfig;
  delete next.playbound_installer.fixes.saves;
  if(!old.playbound_installer?.fixes) delete next.playbound_installer.fixes;
  if(!old.playbound_installer) delete next.playbound_installer;
  assert.deepEqual(next,old,op.key);
  assert.deepEqual(Object.keys(op.expected),['installConfig']);
 }
});
for(const op of wave.operations) {
 const f=fixes(op), [game,edition]=op.key.split('/');
 if(f.saves===false) {
  test(`${op.key}: explicit save opt-out defeats a parent recipe`,()=>{
   for(const platform of ['win32','darwin','linux']) assert.equal(locations.saveDirFor(game,{platform,fixes:mergeFixes({saves:{path:'C:/unrelated'}},f)}),null);
  });continue;
 }
 for(const [platform,profile] of Object.entries(f.saves)) {
  if(profile===false) continue;
  test(`${op.key}/${platform}: actual SaveData roundtrip and safety undo`, async t=>{
   const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pb-j2-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
   const home=path.join(temp,'home'), exeDir=path.join(temp,'selected-edition');fs.mkdirSync(exeDir,{recursive:true});
   const marker=profile.path.directory.marker;
   const executable=path.join(exeDir,marker || 'desktop.jar');write(exeDir,path.basename(executable),'fixture executable marker');
   const ctx={platform,home,exeDir,executable,installDir:path.join(temp,'wrong-parent-install'),xdgDataHome:path.join(temp,'custom-xdg'),fixes:f};
   const dir=locations.saveDirFor(game,ctx);assert.ok(dir,op.key);
   if(marker) assert.equal(dir,path.join(exeDir,profile.path.directory.child));
   else {
    const title=edition==='rat-king-adventure'?'Rat King Adventures':'RKPD2';
    const expected=platform==='win32'?path.join(home,'AppData/Roaming/.zrp200',title):platform==='darwin'?path.join(home,'Library/Application Support',title):path.join(ctx.xdgDataHome,'.zrp200',title.toLowerCase().replaceAll(' ','-'));
    assert.equal(dir,expected);
    if(platform!=='win32') assert.equal(locations.saveDirFor(game,{...ctx,executable:path.join(exeDir,'game.exe')}),null);
   }
   const selected=marker?['000001 - Game1/SAVEGAME.sav','000001 - Game1/GLOBALVARS.res','000001 - Game1/PARTYTABLE.res','000001 - Game1/savenfo.res','000001 - Game1/Screen.tga']:['game1/game.dat','game1/depth1.dat','game1/depth2-branch1.dat','badges.dat','rankings.dat','journal.dat','bones.dat'];
   const unrelatedRoot=dir;
   for(const n of selected)write(dir,n,'before '+n);
   write(unrelatedRoot,'preferences.ini','local prefs');write(unrelatedRoot,'account.token','local auth');
   const slotPreferences=marker?'000001 - Game1/preferences.ini':'game1/preferences.ini';write(dir,slotPreferences,'slot unrelated');
   const other=path.join(temp,'other-edition');write(other,'SAVEGAME.sav','other edition');
   const sd=createSaveData({snapshotRoot:path.join(temp,'snapshots')});const options={filter:profile.path};
   const snap=await sd.snapshot(game,edition,dir,options);assert.equal(snap.status,'captured');assert.equal(snap.files,selected.length);
   for(const n of selected)write(dir,n,'after '+n);
   write(unrelatedRoot,'preferences.ini','changed prefs');write(unrelatedRoot,'account.token','changed auth');
   const restored=await sd.restore(game,edition,dir,snap.id,options);
   for(const n of selected)assert.equal(fs.readFileSync(path.join(dir,n),'utf8'),'before '+n);
   assert.equal(fs.readFileSync(path.join(unrelatedRoot,'preferences.ini'),'utf8'),'changed prefs');assert.equal(fs.readFileSync(path.join(unrelatedRoot,'account.token'),'utf8'),'changed auth');
   assert.equal(fs.readFileSync(path.join(other,'SAVEGAME.sav'),'utf8'),'other edition');
   assert.equal(fs.readFileSync(path.join(dir,slotPreferences),'utf8'),'slot unrelated');
   assert.ok(restored.safetySnapshot);await sd.restore(game,edition,dir,restored.safetySnapshot,options);
   for(const n of selected)assert.equal(fs.readFileSync(path.join(dir,n),'utf8'),'after '+n);
   assert.equal(locations.saveDirFor(game,{...ctx,fixes:mergeFixes(f,{saves:false})}),null);
   assert.match(profile.verified,/not gameplay tested/);
   if(marker){fs.unlinkSync(executable);assert.equal(locations.saveDirFor(game,ctx),null);}
  });
 }
}

test('KOTOR separate-copy contract is conditional; shared-root limitation is explicit', t => {
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pb-j2-kotor-shared-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const research=require('../../platform/scripts/catalog-waves/cloud-completion-J2-editions.research.json');
 for(const row of research.kotorIsolationCorrection.withdrawnProposals){
  const op=wave.operations.find(o=>o.key===row.key),game=op.key.split('/')[0];
  assert.ok(op.expected.installConfig.manual);assert.equal(op.expected.installConfig.playbound_installer?.kind,undefined);
  const old=row.withdrawnProfile.win32,marker=old.path.directory.marker;
  const exeDir=path.join(temp,game),executable=path.join(exeDir,marker);write(exeDir,marker,'fixture marker');
  const ctx={platform:'win32',exeDir,executable,installDir:exeDir,home:temp};
  const prior={saves:row.withdrawnProfile};
  const base=locations.saveDirFor(game,{...ctx,editionSlug:'official',fixes:prior});
  const mod=locations.saveDirFor(game,{...ctx,editionSlug:op.key.split('/')[1],fixes:prior});
  assert.ok(base);assert.equal(base,mod,'prior marker cannot distinguish content using the same install');
  assert.equal(locations.saveDirFor(game,{...ctx,fixes:fixes(op)}),base);
  assert.match(fixes(op).saves.win32.path.notice,/Shared folders are not detected automatically and are unsupported/);
 }
});
