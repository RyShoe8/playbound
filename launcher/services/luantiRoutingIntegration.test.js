'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite'),{createSaveData}=require('./SaveData'),{createSaveOperations}=require('./saveOperations');
const locations=require('./saveLocations');
const saves=require('../../platform/scripts/catalog-waves/cloud-completion-G3-luanti.requires-launcher.json').operations[0].set['launcherInstall.fixes'];
test('real controller selects Luanti adapter for local and cloud operations; no raw credential fallback',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'luanti-routing-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 t.mock.method(require('./luantiPortableIdentity'),'assertReviewedExecutable',()=>{}); // only synthetic binary proof; real verifier has an official asset receipt
 for(const d of ['bin','builtin','games/test','worlds/one','scratch'])await fs.mkdir(path.join(root,d),{recursive:true});
 for(const f of ['bin/luanti.exe','builtin/init.lua','games/test/game.conf'])await fs.writeFile(path.join(root,f),'synthetic');
 const world=path.join(root,'worlds/one');await fs.writeFile(path.join(world,'world.mt'),'gameid = test\nbackend = sqlite3\nplayer_backend = sqlite3\nmod_storage_backend = sqlite3\nauth_backend = sqlite3\npgsql_password = SECRET\n');
 await fs.writeFile(path.join(world,'auth.sqlite'),'SECRET');
 const db=new DatabaseSync(path.join(world,'map.sqlite'));db.exec("CREATE TABLE progress(value TEXT); INSERT INTO progress VALUES('saved')");db.close();
 const data=createSaveData({snapshotRoot:path.join(root,'history')}),context={platform:'win32',exeDir:path.join(root,'bin'),executable:path.join(root,'bin/luanti.exe'),launchArgs:[],fixes:saves};
 let held=false,clones=0,checks=0,settings={},cloudId;
 const cloud={withSaveData(adapter){clones++;assert.notEqual(adapter,data);return {async upload(slug,edition,dir,opts){const snap=await adapter.snapshot(slug,edition,dir,opts);cloudId=snap.id;return {status:'uploaded'};},async download(slug,edition,dir,id,opts){return adapter.restore(slug,edition,dir,id,opts);}};}};
 const operations=createSaveOperations({saveData:data,cloudSaves:cloud,contextFor:()=>context,loadSettings:()=>settings,saveSettings:s=>settings=s,
  luanti:{scratchRoot:path.join(root,'scratch'),assertClosed:()=>{checks++;},withClosedWorlds:async(_slug,work)=>{assert.equal(held,false);held=true;try{return await work();}finally{held=false;}},validateDependencies:()=>held}});
 assert.equal(locations.saveDirFor('luanti',context),null,'selector without binding never falls back to legacy worlds');
 const snap=await operations.snapshot('luanti','official');assert.equal(snap.status,'captured');
 assert.ok(!(await fs.readFile(path.join(snap.dir,'one/world.mt'),'utf8')).includes('SECRET'));await assert.rejects(fs.stat(path.join(snap.dir,'one/auth.sqlite')),{code:'ENOENT'});
 assert.equal((await operations.upload('luanti','official')).status,'uploaded');
 const update=new DatabaseSync(path.join(world,'map.sqlite'));update.exec("UPDATE progress SET value='changed'");update.close();
 assert.equal((await operations.download('luanti','official',cloudId)).status,'restored');
 const read=new DatabaseSync(path.join(world,'map.sqlite'));assert.equal(read.prepare('SELECT value FROM progress').get().value,'saved');read.close();
 assert.equal(await fs.readFile(path.join(world,'auth.sqlite'),'utf8'),'SECRET');assert.ok(clones>=3);assert.ok(checks>0);assert.equal(held,false);
});
