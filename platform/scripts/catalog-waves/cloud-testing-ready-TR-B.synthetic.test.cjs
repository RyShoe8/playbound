const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const locations=require('../../../launcher/services/saveLocations');
const {createSaveData}=require('../../../launcher/services/SaveData');
const wave=require('./cloud-testing-ready-TR-B.json');
test('TR-B exact scope and dotted null guards preserve unrelated fields',()=>{
 assert.equal(wave.operations.length,13);assert.equal(new Set(wave.operations.map(o=>o.key)).size,13);
 assert.equal(wave.operations.filter(o=>o.kind==='game').length,7);
 for(const op of wave.operations){const field=op.kind==='game'?'launcherInstall.fixes':'installConfig.playbound_installer.fixes';assert.deepEqual(op.expected,{[field]:null});assert.deepEqual(Object.keys(op.set),[field]);assert.deepEqual(Object.keys(op.set[field]),['saves']);}
});
for(const op of wave.operations){const saves=Object.values(op.set)[0].saves;
 if(saves===false){test(op.key+' explicit unresolved root blocks inherited saves',()=>assert.equal(locations.saveDirFor(op.key.split('/')[0],{fixes:{saves}}),null));continue;}
 for(const [platform,profile] of Object.entries(saves)){
 if(profile===false){test(op.key+' '+platform+' unresolved route disabled',()=>assert.equal(locations.saveDirFor(op.key.split('/')[0],{platform,fixes:{saves}}),null));continue;}
 for(const portable of profile.path.directory?.preferExisting||profile.path.directory?.path?.preferExisting?[false,true]:[false])test(`${op.key} ${platform} ${portable?'portable':'default'} real SaveData roundtrip`,async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'trb-save-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const exeDir=path.join(root,'install');fs.mkdirSync(exeDir);const executable=path.join(exeDir,platform==='win32'?'game.exe':'game');fs.writeFileSync(executable,'synthetic identity only');
  if(portable)fs.mkdirSync(path.join(exeDir,'data'));
  const ctx={platform,home:root,appData:path.join(root,'Roaming'),localAppData:path.join(root,'Local'),xdgDataHome:path.join(root,'xdg-data'),xdgConfigHome:path.join(root,'xdg-config'),savedGames:path.join(root,'SavedGames'),installDir:exeDir,exeDir,executable,fixes:{saves}};
  const slug=op.key.split('/')[0],dir=locations.saveDirFor(slug,ctx);assert.ok(dir);assert.ok(dir.startsWith(root));
  if(portable)assert.equal(dir,path.join(exeDir,'data','cities'));
  const samples=[...new Set(profile.path.files.map(pattern=>pattern.replaceAll('**/','nested/').replaceAll('*','slot')))];
  const write=(file,data)=>{const full=path.join(dir,file);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,data);};
  // These are artificial progress payloads, never game files or gameplay acceptance.
  for(const sample of samples)write(sample,'synthetic progress');
  const excluded='private/token.json';write(excluded,'local credential sentinel');
  const service=createSaveData({snapshotRoot:path.join(root,'snapshots')}),filter=locations.policyFor(slug,ctx).filter;
  const snap=await service.snapshot('fixture','edition',dir,{filter});assert.equal(snap.status,'captured');
  // Case-insensitive Windows filenames may collapse SC2/sc2 fixtures.
  assert.equal(snap.files,new Set(samples.map(f=>process.platform==='win32'?f.toLowerCase():f)).size);
  for(const sample of samples)write(sample,'changed');await service.restore('fixture','edition',dir,snap.id,{filter});
  for(const sample of samples)assert.equal(fs.readFileSync(path.join(dir,sample),'utf8'),'synthetic progress');assert.equal(fs.readFileSync(path.join(dir,excluded),'utf8'),'local credential sentinel');
  fs.rmSync(dir,{recursive:true});await service.restore('fixture','edition',dir,snap.id,{filter});for(const sample of samples)assert.equal(fs.readFileSync(path.join(dir,sample),'utf8'),'synthetic progress');assert.equal(fs.existsSync(path.join(dir,excluded)),false);
  assert.ok(profile.path.notice.length<=300);assert.match(profile.verified,/not gameplay tested/);
  if(platform!=='win32'){assert.equal(profile.path.directory.requires,'native-runtime');assert.equal(locations.saveDirFor(slug,{...ctx,executable:path.join(exeDir,'wine.exe')}),null);}
 });
 }
}
