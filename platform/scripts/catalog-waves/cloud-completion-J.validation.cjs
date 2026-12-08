// Synthetic bytes only; never launches games, reads accounts or connects to a DB.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const repo = path.resolve(__dirname, '../../..');
const wave = require('./cloud-completion-J.json');
const evidence = require('./cloud-completion-J.research.json');
for(const op of wave.operations) {
  const [slug,editionSlug]=op.key.split('/');
  const snapshot=evidence.publicSnapshots.find(s=>s.slug===slug);
  const actual=op.kind==='game'?snapshot.install.fixes:snapshot.editions.editions.find(e=>e.slug===editionSlug).installConfig.playbound_installer.fixes;
  assert.deepEqual(Object.values(op.expected)[0]??null,actual??null);
  const before={...(actual||{})},after={...Object.values(op.set)[0]};delete before.saves;delete after.saves;
  assert.deepEqual(after,before,'Only save fields may change');
}
const corsixOp=wave.operations.find(op=>op.key==='theme-hospital/corsixth');
assert.deepEqual(Object.values(corsixOp.set)[0].saves.win32,Object.values(corsixOp.expected)[0].saves.win32);
const tmp = fs.mkdtempSync(path.join(process.env.TEMP || require('node:os').tmpdir(), 'wave-j-roundtrip-'));
const revision = '61c87509a7aa93a183fdb1f6393b00f6ac1475ee';
function write(root, rel, data) { const dest = path.join(root, rel); fs.mkdirSync(path.dirname(dest), {recursive:true}); fs.writeFileSync(dest,data); }
function files(root) { return fs.readdirSync(root,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(root,e.name)).map(x=>e.name+'/'+x):[e.name]).sort(); }
function fixes(key) { return Object.values(wave.operations.find(x=>x.key===key).set)[0]; }
function show(file) { return execFileSync('git',['show',`${revision}:launcher/${file}`],{cwd:repo}); }
const shipped = path.join(tmp,'shipped');
for (const file of ['services/SaveData.js','services/filteredSaves.js','services/saveLocations.js','services/launchFixes/catalogFixes.js']) write(shipped,file,show(file));
fs.cpSync(path.dirname(require.resolve('@xmldom/xmldom/package.json',{paths:[path.join(repo,'launcher')]})),path.join(shipped,'node_modules/@xmldom/xmldom'),{recursive:true});
assert.equal(JSON.parse(show('package.json')).version,'0.3.250');
assert.ok(!show('services/saveLocations.js').toString().includes('%XDG_CONFIG_HOME%'));
const results=[];
async function suite(label,modules) {
  const loc=require(path.join(modules,'services/saveLocations'));
  const {mergeFixes}=require(path.join(modules,'services/launchFixes/catalogFixes'));
  const {createSaveData}=require(path.join(modules,'services/SaveData'));
  const sd=createSaveData({snapshotRoot:path.join(tmp,label,'snapshots')});
  const cases=[['lara-windows','tomb-raider-123','desktop-native','win32'],['corsix-windows','theme-hospital','corsixth','win32']];
  if(label==='checkout') for(const platform of ['darwin','linux']) for(const suffix of ['default','custom']) cases.push([`corsix-${platform}-${suffix}`,'theme-hospital','corsixth',platform]);
  for(const [name,slug,edition,platform] of cases) {
    const root=path.join(tmp,label,name),home=path.join(root,'home'),appData=path.join(root,'appdata');
    const config=fixes(`${slug}/${edition}`);
    const ctx={platform,home,appData,fixes:config,executable:path.join(root,platform==='win32'?'game.exe':'game-native'),xdgConfigHome:name.endsWith('custom')?path.join(root,'custom-config'):''};
    const expected=edition==='desktop-native'?path.join(appData,'OpenLara'):path.join(platform==='win32'?appData:ctx.xdgConfigHome||path.join(home,'.config'),'CorsixTH','Saves');
    assert.equal(loc.saveDirFor(slug,ctx),expected);
    const policy=loc.policyFor(slug,ctx);assert.ok(policy.filter);
    const saves=edition==='desktop-native'?{'savegame.dat':Buffer.from('OLS2\0synthetic-campaign')}:{'Hospital.sav':Buffer.from('synthetic-hospital\0'),'Autosaves/Autosave1.sav':Buffer.from('synthetic-auto'),'quicksave.qs':Buffer.from('synthetic-quick')};
    if(edition==='corsixth'&&platform==='win32')delete saves['quicksave.qs']; // Preserve the existing Windows recipe exactly.
    const excluded=['settings','config.txt','auth.json','cache/shader.bin','logs/run.log','savegame.dat.bak','preferences.ini'];
    for(const [rel,bytes] of Object.entries(saves))write(expected,rel,bytes);
    for(const rel of excluded)write(expected,rel,'old-preference-or-fake-auth');
    const snap=await sd.snapshot(slug,edition,expected,policy);assert.equal(snap.status,'captured');
    assert.deepEqual(files(snap.dir).filter(x=>x!=='.playbound-snapshot.json'),Object.keys(saves).sort());
    for(const rel of Object.keys(saves))write(expected,rel,'progressed');
    for(const rel of excluded)write(expected,rel,'new:'+rel);
    const restored=await sd.restore(slug,edition,expected,snap.id,policy);assert.equal(restored.status,'restored');assert.ok(restored.safetySnapshot);
    for(const [rel,bytes] of Object.entries(saves))assert.deepEqual(fs.readFileSync(path.join(expected,rel)),bytes);
    for(const rel of excluded)assert.equal(fs.readFileSync(path.join(expected,rel),'utf8'),'new:'+rel);
    await sd.restore(slug,edition,expected,restored.safetySnapshot);
    for(const rel of Object.keys(saves))assert.equal(fs.readFileSync(path.join(expected,rel),'utf8'),'progressed');
    for(const rel of excluded)assert.equal(fs.readFileSync(path.join(expected,rel),'utf8'),'new:'+rel);
    assert.equal(fs.existsSync(path.join(expected,'.playbound-snapshot.json')),false);
    await assert.rejects(sd.restore(slug,'official',expected,snap.id),/not found/);
    assert.equal((await sd.list(slug,'official')).length,0);
    results.push(`${label}/${name}: filtered snapshot, byte restore, safety undo, preferences/auth preserved, original-edition history isolated`);
  }
  for(const slug of ['strikers-club','the-spike-cross']) for(const platform of ['win32','darwin','linux']) {
    const config=fixes(slug);assert.equal(loc.supportsCloudSaves(slug,{platform,fixes:config}),false);assert.equal(loc.saveDirFor(slug,{platform,fixes:config}),null);
  }
  const strikers=evidence.publicSnapshots.find(s=>s.slug==='strikers-club');
  for(const edition of strikers.editions.editions) {
    assert.equal(edition.installConfig.steam.appId,'1952920');
    assert.equal(loc.supportsCloudSaves('strikers-club',{platform:'win32',fixes:mergeFixes(fixes('strikers-club'),edition.installConfig.playbound_installer?.fixes||{})}),false);
  }
  for(const platform of ['darwin','linux']) assert.equal(loc.saveDirFor('tomb-raider-123',{platform,fixes:fixes('tomb-raider-123/desktop-native')}),null);
  const inherited=mergeFixes({saves:{win32:{path:'bad-parent',verified:'synthetic'},linux:{path:'bad-wine',verified:'synthetic'}}},fixes('tomb-raider-123/desktop-native'));
  assert.equal(loc.saveDirFor('tomb-raider-123',{platform:'linux',fixes:inherited}),null);
  const extraCases = [
    ['starbound','win64','storage',{'player/pilot.player':'character','player/pilot.shipworld':'ship','universe/planet.world':'world','universe/system.system':'system','universe/pilot.clientcontext':'location','universe/universe.dat':'outpost','universe/universe.chunks':'stars'},['starbound.config','starbound_server.config','auth.json','player/pilot.player.bak1']],
    ['starbound','win32','storage',{'player/pilot.player':'character','player/pilot.shipworld':'ship','universe/planet.world':'world'},['starbound.config','starbound_server.config','auth.json']],
    ['starbound','','storage',{'player/pilot.player':'character','player/pilot.shipworld':'ship','universe/planet.world':'world'},['starbound.config','starbound_server.config','auth.json']],
    ['sudden-strike-2-gold','','plr/savegames',{'SyntheticPilot/campaign-slot':'campaign'},[]],
    ['super-sidekicks','','Data',{'~savegame.bin':'synthetic-native-progress','~localsav.bin':'synthetic-local-progress'},['~options.bin','~windows.bin','auth.json']],
    ['visual-pinball-x','','user',{'VPReg.stg':'synthetic score plus intentionally bundled table preferences'},['VPinballX.ini','auth.json']],
    ['visual-pinball-x','native-darwin','.vpinball',{'VPReg.ini':'[syntheticTable]\nscore=100\ndmdcolor=blue'},['VPinballX.ini','auth.json']],
    ['visual-pinball-x','native-linux','.vpinball',{'VPReg.ini':'[syntheticTable]\nscore=200\ndmdcolor=green'},['VPinballX.ini','auth.json']],
    ['wreckage','Bin64','Game/Libs/UI/Chapters',{'Profile.xml':'<syntheticChapter progress="3"/>'},['ChapterNames.xml','auth.json']],
    ['wreckage','Bin32','Game/Libs/UI/Chapters',{'Profile.xml':'<syntheticChapter progress="2"/>'},['ChapterNames.xml','auth.json']],
  ];
  for(const [slug,bin,child,payload,excluded] of extraCases) {
    if(!wave.operations.some(op=>op.key===slug)) continue;
    const installDir=path.join(tmp,label,slug,bin||'root'),exeDir=path.join(installDir,bin),dir=path.join(installDir,child);
    fs.mkdirSync(exeDir,{recursive:true});
    const ctx={platform:bin.startsWith('native-')?bin.slice(7):'win32',home:installDir,installDir,exeDir,fixes:fixes(slug)};
    ctx.executable=path.join(exeDir,bin.startsWith('native-')?'VPinballX_GL':'game.exe');
    if(slug==='starbound') {
      assert.equal(loc.saveDirFor(slug,ctx),null);
      write(installDir,'assets/packed.pak','synthetic root marker');
      if(label==='v0.3.250') { assert.equal(loc.saveDirFor(slug,ctx),null);results.push(`${label}/starbound/${bin||'root'}: nested-marker upgrade gate resolves null`);continue; }
    }
    if(label==='v0.3.250'&&bin.startsWith('native-')) { assert.equal(loc.saveDirFor(slug,ctx),null);results.push(`${label}/${slug}/${ctx.platform}: native-runtime upgrade gate resolves null`);continue; }
    if(slug==='sudden-strike-2-gold'||slug==='wreckage'||slug==='super-sidekicks') {
      assert.equal(loc.saveDirFor(slug,ctx),null);
      write(installDir,slug==='wreckage'?'system.cfg':slug==='super-sidekicks'?'NeoGeo.exe':'sudtest.ini','synthetic marker');
    }
    assert.equal(path.normalize(loc.saveDirFor(slug,ctx)),dir);
    const policy=loc.policyFor(slug,ctx);assert.ok(policy.filter);
    for(const [rel,data] of Object.entries(payload))write(dir,rel,data);
    for(const rel of excluded)write(dir,rel,'old');
    // Real save directories are narrow; unrelated auth/preferences live outside them.
    const unrelated=['settings.ini','account/auth.json','cache/compiled.bin'];
    for(const rel of unrelated)write(installDir,rel,'old');
    const snap=await sd.snapshot(slug,'official',dir,policy);assert.equal(snap.status,'captured');
    assert.deepEqual(files(snap.dir).filter(x=>x!=='.playbound-snapshot.json'),Object.keys(payload).sort());
    for(const rel of Object.keys(payload))write(dir,rel,'progressed');
    for(const rel of excluded)write(dir,rel,'new:'+rel);
    for(const rel of unrelated)write(installDir,rel,'new:'+rel);
    const restored=await sd.restore(slug,'official',dir,snap.id,policy);assert.equal(restored.status,'restored');
    for(const [rel,data] of Object.entries(payload))assert.equal(fs.readFileSync(path.join(dir,rel),'utf8'),data);
    for(const rel of excluded)assert.equal(fs.readFileSync(path.join(dir,rel),'utf8'),'new:'+rel);
    for(const rel of unrelated)assert.equal(fs.readFileSync(path.join(installDir,rel),'utf8'),'new:'+rel);
    await sd.restore(slug,'official',dir,restored.safetySnapshot);
    for(const rel of Object.keys(payload))assert.equal(fs.readFileSync(path.join(dir,rel),'utf8'),'progressed');
    await assert.rejects(sd.restore(slug,'different-engine',dir,snap.id),/not found/);
    if(slug!=='visual-pinball-x') for(const platform of ['darwin','linux'])assert.equal(loc.saveDirFor(slug,{...ctx,platform}),null);
    results.push(`${label}/${slug}/${bin||'root'}: byte roundtrip, safety undo, narrow payload, unrelated preferences/auth preserved, unsupported platforms and edition isolation passed`);
  }
  results.push(`${label}: provider opt-outs, both Strikers editions, OpenLara unsupported-host override passed`);
  for(const platform of ['darwin','linux']) for(const key of ['theme-hospital/corsixth','visual-pinball-x']) {
    const slug=key.split('/')[0],config=fixes(key),root=path.join(tmp,label,'gates');
    assert.equal(loc.saveDirFor(slug,{platform,home:root,fixes:config,executable:path.join(root,'windows.exe')}),null);
    assert.equal(loc.saveDirFor(slug,{platform,home:root,fixes:config}),null);
    if(label==='v0.3.250')assert.equal(loc.saveDirFor(slug,{platform,home:root,fixes:config,executable:path.join(root,'native')}),null);
  }
  results.push(`${label}: Unix Wine/missing-executable gates reject native profiles`);
}
(async()=>{
  const {parseWave}=await import('../insert-catalog-wave.ts');assert.equal(parseWave(wave).operations.length,9);
  await suite('checkout',path.join(repo,'launcher'));await suite('v0.3.250',shipped);
  const report={passed:true,hostPlatform:process.platform,shippedRevision:revision,fixtureRoot:tmp,results,limitations:['Synthetic bytes; not gameplay tested; no native Mac/Linux execution.','New native Corsix/VPX profiles require next launcher release; old 0.3.250 fails closed. Corsix additionally needs XDG_CONFIG_HOME support.','Native-runtime gate tested with synthetic executable contexts, not a real Wine launch.','Starbound bounded nested-marker recipe requires next launcher release; shipped 0.3.250 fails closed for root/win32/win64 contexts.']};
  fs.writeFileSync(path.join(__dirname,'cloud-completion-J.validation-result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
