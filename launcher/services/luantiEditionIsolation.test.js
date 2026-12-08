'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite'),{createSaveData}=require('./SaveData'),{bindRuntime,DISTRIBUTION}=require('./luantiRuntimeBinding');
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'luanti-editions-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));t.mock.method(require('./luantiPortableIdentity'),'assertReviewedExecutable',()=>{});
 for(const d of ['bin','builtin','scratch','games/nodecore','games/mineclone2','worlds/node','worlds/voxel'])await fs.mkdir(path.join(root,d),{recursive:true});
 for(const f of ['bin/luanti.exe','builtin/init.lua','games/nodecore/game.conf','games/mineclone2/game.conf'])await fs.writeFile(path.join(root,f),'fixture');
 for(const [name,gameid] of [['node','nodecore'],['voxel','mineclone2']]){
  const dir=path.join(root,'worlds',name);await fs.writeFile(path.join(dir,'world.mt'),`gameid = ${gameid}\nbackend = sqlite3\nplayer_backend = sqlite3\nmod_storage_backend = sqlite3\nauth_backend = sqlite3\nprivate_token = KEEP\n`);
  await fs.writeFile(path.join(dir,'map_meta.txt'),'mg_name = v7\nseed = 42\nwater_level = 1\nmapgen_limit = 31000\nmg_flags = caves,dungeons,light,decorations,biomes,ores\nchunksize = 5\n[end_of_params]\n');await fs.writeFile(path.join(dir,'env_meta.txt'),'game_time = 42\ntime_of_day = 6000\nEnvArgsEnd\n');
  const db=new DatabaseSync(path.join(dir,'map.sqlite'));db.exec(`CREATE TABLE progress(value TEXT); INSERT INTO progress VALUES('${name}-original')`);db.close();await fs.writeFile(path.join(dir,'auth.sqlite'),'PRIVATE');
 }
 const data=createSaveData({snapshotRoot:path.join(root,'history')}),context={platform:'win32',executable:path.join(root,'bin/luanti.exe'),launchArgs:['--name','Player','--gameid','nodecore']};const dependencies=[];
 const bind=()=>bindRuntime({descriptor:{version:1,distribution:DISTRIBUTION},contextFor:()=>context,saveData:data,scratchRoot:path.join(root,'scratch'),withClosedWorlds:work=>work(),assertCurrent:()=>{},validateDependencies:({gameId})=>{dependencies.push(gameId);return true;}});
 const change=(name,value)=>{const db=new DatabaseSync(path.join(root,'worlds',name,'map.sqlite'));try{db.prepare('UPDATE progress SET value=?').run(value);}finally{db.close();}};
 const read=name=>{const db=new DatabaseSync(path.join(root,'worlds',name,'map.sqlite'));try{return db.prepare('SELECT value FROM progress').get().value;}finally{db.close();}};
 return {root,data,context,bind,dependencies,change,read};
}
test('selected NodeCore snapshot/restore and safety history exclude VoxeLibre worlds',async t=>{
 const f=await fixture(t),b=f.bind();assert.equal(b.selectedGameId,'nodecore');const snap=await b.adapter.snapshot('luanti','nodecore',b.directory);await assert.rejects(fs.stat(path.join(snap.dir,'voxel')),{code:'ENOENT'});assert.ok((await fs.readdir(snap.dir)).includes('node'));assert.ok(f.dependencies.every(id=>id==='nodecore'));
 f.change('node','node-new');f.change('voxel','voxel-new');const foreignBefore=await fs.readFile(path.join(f.root,'worlds/voxel/map.sqlite'));const result=await b.adapter.restore('luanti','nodecore',b.directory,snap.id);assert.equal(f.read('node'),'node-original');assert.equal(f.read('voxel'),'voxel-new');assert.deepEqual(await fs.readFile(path.join(f.root,'worlds/voxel/map.sqlite')),foreignBefore);await assert.rejects(fs.stat(path.join(f.data.gameRoot('luanti','nodecore'),result.safetySnapshot,'voxel')),{code:'ENOENT'});
});
test('incoming archive for another game is rejected before any live writes',async t=>{
 const f=await fixture(t),b=f.bind(),snap=await b.adapter.snapshot('luanti','nodecore',b.directory);const meta=path.join(snap.dir,'node/world.mt');await fs.writeFile(meta,(await fs.readFile(meta,'utf8')).replace('gameid = nodecore','gameid = mineclone2'));f.change('node','keep-node');f.change('voxel','keep-voxel');await assert.rejects(b.adapter.restore('luanti','nodecore',b.directory,snap.id),{code:'LUANTI_ARCHIVE_GAME_ID'});assert.equal(f.read('node'),'keep-node');assert.equal(f.read('voxel'),'keep-voxel');
});
test('fresh selected-world restore preserves other-edition worlds and excludes their custom backends',async t=>{
 const f=await fixture(t),b=f.bind(),snap=await b.adapter.snapshot('luanti','nodecore',b.directory);await fs.rm(path.join(f.root,'worlds/node'),{recursive:true});const other=path.join(f.root,'worlds/voxel/world.mt');await fs.writeFile(other,'gameid = mineclone2\nbackend = postgresql\npgsql_password = KEEP\n');const foreignBefore=await fs.readFile(path.join(f.root,'worlds/voxel/map.sqlite'));
 assert.equal((await b.adapter.snapshot('luanti','nodecore',b.directory)).status,'no-saves');await b.adapter.restore('luanti','nodecore',b.directory,snap.id);assert.equal(f.read('node'),'node-original');assert.deepEqual(await fs.readFile(path.join(f.root,'worlds/voxel/map.sqlite')),foreignBefore);assert.match(await fs.readFile(other,'utf8'),/pgsql_password = KEEP/);
});
test('base no-gameid scope retains both worlds and bound gameid changes reject',async t=>{
 const f=await fixture(t);f.context.launchArgs=[];const base=f.bind();assert.equal(base.selectedGameId,null);const snap=await base.adapter.snapshot('luanti','official',base.directory);for(const name of ['node','voxel'])assert.ok((await fs.stat(path.join(snap.dir,name))).isDirectory());f.context.launchArgs=['--gameid','nodecore'];assert.throws(base.assertCurrent,{code:'LUANTI_RUNTIME'});
});
