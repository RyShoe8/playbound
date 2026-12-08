// Synthetic filesystem fixtures only: no game execution, private saves, network or DB.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const locations=require('../../../launcher/services/saveLocations');
const {createSaveData}=require('../../../launcher/services/SaveData');
const wave=require('./cloud-completion-G2.json'),field='launcherInstall.fixes';
const cases=[
 ['seven-kingdoms-ancient-adversaries','linux',['slot.sav','AUTO.SVM'],['config.dat','credentials.txt','nested/slot.sav'],'7kfans.com/7kaa'],
 ['meteorite','darwin',['savegame.save'],['settings.cfg','tokens.dat','nested/savegame.save'],'Library/Application Support/Godot/app_userdata/Meteorite'],
 ['terraria','linux',['Players/Hero.plr','Players/Hero/1.map','Worlds/Home.wld'],['config.json','Players/Hero.plr.bak','tModLoader/Worlds/Home.wld','Worlds/Home.wld.bak','tokens.dat'],'Terraria'],
 ['ysoccer','linux',['savegame.json','DIY/cup.json','PRESET/league.json'],['settings.json','DIY/deeper/cup.json','tokens.dat'],'data/saves/competitions']
];
function fixture(t){const p=fs.mkdtempSync(path.join(os.tmpdir(),'pb-g2-'));t.after(()=>fs.rmSync(p,{recursive:true,force:true}));return p;}
function write(root,f,data){const p=path.join(root,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data);}
for(const [slug,platform,files,excluded,suffix] of cases){
 const op=wave.operations.find(o=>o.key===slug),fixes=op.set[field];
 for(const custom of (['terraria','seven-kingdoms-ancient-adversaries'].includes(slug)?[false,true]:[false]))test(slug+' real SaveData roundtrip '+(custom?'custom-XDG':'default'),async t=>{
  const home=fixture(t),exeDir=path.join(home,'game');const ctx={platform,home,exeDir,installDir:exeDir,executable:path.join(exeDir,'native-game'),xdgDataHome:custom?path.join(home,'custom-data'):'',fixes};
  const dir=locations.saveDirFor(slug,ctx);const base=slug==='ysoccer'?exeDir:platform==='darwin'?home:ctx.xdgDataHome||path.join(home,'.local/share');assert.equal(dir,path.join(base,suffix));
  for(const f of files)write(dir,f,'saved:'+f);for(const f of excluded)write(dir,f,'keep');
  const filter=locations.policyFor(slug,ctx).filter,service=createSaveData({snapshotRoot:path.join(home,'snapshots')});const snap=await service.snapshot(slug,'official',dir,{filter});assert.equal(snap.status,'captured');assert.equal(snap.files,files.length);
  for(const f of files)write(dir,f,'changed');for(const f of excluded)write(dir,f,'new unrelated');await service.restore(slug,'official',dir,snap.id,{filter});
  for(const f of files)assert.equal(fs.readFileSync(path.join(dir,f),'utf8'),'saved:'+f);for(const f of excluded)assert.equal(fs.readFileSync(path.join(dir,f),'utf8'),'new unrelated');
  fs.rmSync(dir,{recursive:true});await service.restore(slug,'official',dir,snap.id,{filter});for(const f of files)assert.equal(fs.readFileSync(path.join(dir,f),'utf8'),'saved:'+f);for(const f of excluded)assert.equal(fs.existsSync(path.join(dir,f)),false);
 });
 test(slug+' native gate and unchanged fields',t=>{const home=fixture(t),ctx={home,platform,exeDir:home,xdgDataHome:'',fixes};for(const executable of [undefined,path.join(home,'game.exe'),path.join(home,'game.COM')])assert.equal(locations.saveDirFor(slug,{...ctx,executable}),null);assert.equal(fixes.saves[platform].path.directory.requires,'native-runtime');
  for(const [key,value] of Object.entries(op.expected[field]))if(key!=='saves')assert.deepEqual(fixes[key],value);
  for(const [oldPlatform,value] of Object.entries(op.expected[field].saves))assert.deepEqual(fixes.saves[oldPlatform],value);
  if(platform==='linux'&&slug!=='ysoccer')assert.equal(locations.saveDirFor(slug,{...ctx,executable:path.join(home,'native'),xdgDataHome:'relative'}),null);
 });
}
test('Meteorite guard follows K and preserves K Linux exactly',()=>{const k=require('./cloud-completion-K.json').operations.find(o=>o.key==='meteorite');const g=wave.operations.find(o=>o.key==='meteorite');assert.deepEqual(g.expected,k.set);assert.deepEqual(g.set[field].saves.linux,k.set[field].saves.linux);});
test('wave scope is four save-only records with no installer edits',()=>{assert.equal(wave.operations.length,4);for(const op of wave.operations){assert.deepEqual(Object.keys(op.set),[field]);const before=structuredClone(op.expected[field]),after=structuredClone(op.set[field]);delete before.saves;delete after.saves;assert.deepEqual(after,before);}});
