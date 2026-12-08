const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const locations=require('../../../launcher/services/saveLocations'),{createSaveData}=require('../../../launcher/services/SaveData');
const wave=require('./cloud-completion-G4-editions.json');
for(const op of wave.operations){const saves=op.set.installConfig.playbound_installer.fixes.saves;
 test(op.key+' preserves all non-save fields',()=>{const before=structuredClone(op.expected.installConfig),after=structuredClone(op.set.installConfig);delete after.playbound_installer.fixes.saves;if(!Object.keys(after.playbound_installer.fixes).length)delete after.playbound_installer.fixes;if(!Object.keys(after.playbound_installer).length)delete after.playbound_installer;assert.deepEqual(after,before);});
 if(!saves){test(op.key+' blocks wrong inherited engine recipe',()=>{assert.equal(saves,false);});continue;}
 for(const platform of Object.keys(saves))test(op.key+' '+platform+' actual SaveData roundtrip',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'g4-save-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const exeDir=path.join(root,'game');fs.mkdirSync(exeDir);fs.writeFileSync(path.join(exeDir,'Morrowind.exe'),'fixture');
  const ctx={platform,home:root,appData:path.join(root,'Roaming'),xdgConfigHome:path.join(root,'xdg'),exeDir,executable:path.join(exeDir,platform==='win32'?'Morrowind.exe':'native'),fixes:{saves}};
  const dir=locations.saveDirFor(op.key.split('/')[0],ctx);assert.ok(dir,op.key);const sample=op.key.includes('daggerfall')?'SAVE0/SaveData.txt':op.key.includes('morrowind')?'Campaign.ess':op.key.includes('triplea')?'auto/test.tsvg':op.key.endsWith('uqm-hd')?'starcon2.01':'uqmsave.01';
  const write=(f,v)=>{const p=path.join(dir,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,v);};write(sample,'progress');const excludes=saves[platform].path.files[0]==='*'?['nested/token']:['token.json','Prefs/auth.json','settings.ini'];for(const f of excludes)write(f,'local');
  const service=createSaveData({snapshotRoot:path.join(root,'history')}),filter=locations.policyFor(op.key.split('/')[0],ctx).filter;const snap=await service.snapshot('fixture','official',dir,{filter});assert.equal(snap.status,'captured');assert.equal(snap.files,1);write(sample,'changed');await service.restore('fixture','official',dir,snap.id,{filter});assert.equal(fs.readFileSync(path.join(dir,sample),'utf8'),'progress');for(const f of excludes)assert.equal(fs.readFileSync(path.join(dir,f),'utf8'),'local');fs.rmSync(dir,{recursive:true});await service.restore('fixture','official',dir,snap.id,{filter});assert.equal(fs.readFileSync(path.join(dir,sample),'utf8'),'progress');
  if(platform!=='win32')assert.equal(locations.saveDirFor(op.key.split('/')[0],{...ctx,executable:path.join(root,'windows.exe')}),null);
 });
}
