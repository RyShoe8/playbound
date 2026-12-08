const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const wave=require('../../platform/scripts/catalog-waves/cloud-testing-ready-TR-A.json');
const research=require('../../platform/scripts/catalog-waves/cloud-testing-ready-TR-A.research.json');
const inventory=require('../../platform/scripts/catalog-waves/cloud-testing-ready-inventory.json');
const {createSaveData}=require('./SaveData');
const locations=require('./saveLocations');
const {selectedFiles}=require('./filteredSaves');
const {mergeFixes}=require('./launchFixes/catalogFixes');
const fixes=op=>Object.values(op.set)[0];
test('all seven assigned games and four real editions accounted for; ten exact save-only null guards',()=>{
 assert.equal(wave.operations.length,10); assert.equal(research.outcomes.length,11);
 assert.equal(wave.operations.some(x=>x.key==='castlevania-simons-destiny'),false);
 for(const op of wave.operations){
  const field=op.kind==='game'?'launcherInstall.fixes':'installConfig.playbound_installer.fixes';
  assert.deepEqual(Object.keys(op.set),[field]); assert.deepEqual(op.expected,{[field]:null});
  assert.deepEqual(Object.keys(fixes(op)),['saves']);
  const row=op.kind==='game'?inventory.games.find(x=>x.slug===op.key):inventory.editions.find(x=>`${x.gameSlug}/${x.slug}`===op.key);
  assert.ok(row); assert.equal(row.expectedFixes,null);
  const evidence=research.outcomes.find(x=>x.key===op.key); assert.ok(evidence.sources.length);
  for(const source of evidence.sources) assert.match(research.sources[source].url,/^https:\/\//);
 }
 assert.equal(wave.operations.some(x=>x.key.includes('hyperdisc')),false);
});
for(const fixture of research.syntheticFixtures){
 test(`${fixture.key}: real SaveData filter, restore, safety undo, isolation and platform bounds`,async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'pb-tra-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const op=wave.operations.find(x=>x.key===fixture.key);
  const ctx={platform:'win32',fixes:fixes(op),home:path.join(root,'home'),exeDir:path.join(root,'game'),installDir:path.join(root,'game'),localAppData:path.join(root,'local'),savedGames:path.join(root,'saved-games'),executable:path.join(root,'game','game.exe')};
  const rule=ctx.fixes.saves.win32; const dir=locations.saveDirFor(fixture.key,ctx); assert.ok(dir&&dir.startsWith(root));
  const filter=locations.policyFor(fixture.key,ctx).filter;
  for(const name of [...fixture.positive,...fixture.negative]){
   await fs.mkdir(path.dirname(path.join(dir,name)),{recursive:true});
   await fs.writeFile(path.join(dir,name),fixture.positive.includes(name)?'old progress':'excluded local data');
  }
  assert.deepEqual((await selectedFiles(dir,filter)).sort(),[...fixture.positive].sort());
  const [game,edition='official']=fixture.key.split('/');
  const sd=createSaveData({snapshotRoot:path.join(root,'snapshots')});
  const snap=await sd.snapshot(game,edition,dir,{filter}); assert.equal(snap.status,'captured'); assert.equal(snap.files,fixture.positive.length);
  for(const name of fixture.positive) await fs.writeFile(path.join(dir,name),'new progress');
  const restored=await sd.restore(game,edition,dir,snap.id,{filter}); assert.ok(restored.safetySnapshot);
  for(const name of fixture.positive) assert.equal(await fs.readFile(path.join(dir,name),'utf8'),'old progress');
  for(const name of fixture.negative) assert.equal(await fs.readFile(path.join(dir,name),'utf8'),'excluded local data');
  await sd.restore(game,edition,dir,restored.safetySnapshot,{filter});
  for(const name of fixture.positive) assert.equal(await fs.readFile(path.join(dir,name),'utf8'),'new progress');
  assert.deepEqual(await sd.list(game,'unrelated-edition'),[]);
  for(const platform of ['linux','darwin']) assert.equal(locations.saveDirFor(game,{...ctx,platform}),null);
  assert.equal(locations.saveDirFor(game,{...ctx,fixes:mergeFixes(ctx.fixes,{saves:false})}),null);
  assert.ok(rule.path.notice.length<=300); assert.match(rule.verified,/not gameplay tested/);
 });
}
test('blocked routes explicitly disable saves on every platform and override base inheritance',()=>{
 for(const op of wave.operations.filter(x=>fixes(x).saves===false)){
  for(const platform of ['win32','linux','darwin']) assert.equal(locations.saveDirFor(op.key,{platform,fixes:fixes(op)}),null);
  const base=wave.operations.find(x=>x.key===op.key.split('/')[0]);
  if(op.kind==='edition'&&base) assert.equal(mergeFixes(fixes(base),fixes(op)).saves,false);
  assert.match(research.outcomes.find(x=>x.key===op.key).detail,/Blocked:/);
 }
});

