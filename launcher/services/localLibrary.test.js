"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createLocalLibrary } = require("./localLibrary");
const { storeModel } = require("./connectedStores");
const { steamCache, readIndex } = require("./steamLibraryCache");

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"pb-library-"));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const config = {owner:"user", rows:[]};
  const library = createLocalLibrary({
    app:{getPath:()=>root}, model:storeModel,
    scope:()=>config.owner, discover:async () => config.rows,
  });
  const scan = (games=[], hidden=[]) => library.scan({games},false,new Set(hidden));
  return {root,config,library,scan};
}
function steam(id, review=false) {
  return {id:String(id),title:"Game "+id,store:"Steam",review};
}
test("a quick setup folder check retains the store list for the same account only",async t=>{
  const {config,library,scan}=fixture(t);
  config.rows=[{source:"steam-local",accountRef:"account",games:[steam(1),steam(2)]}];
  const first=await scan();
  config.rows=[];
  const folder=await library.scan({games:[{slug:"catalog",products:["custom-steam-1"]}]},true,new Set(),true);
  assert.deepEqual(folder.games.map(g=>g.slug),["catalog","local:custom-steam-2"]);
  assert.equal(library.current(first.localScan),false);
  config.owner="new";
  const other=await library.scan({games:[]},true,new Set(),true);
  assert.deepEqual(other.games,[]);
});

test("one store product cannot appear as both an install and a second uninstalled game",async t=>{
  const {config,library,scan} = fixture(t);
  config.rows=[
    {source:"steam-local",accountRef:"account",games:[steam(1),steam(2,true),steam(3,true)]},
    {source:"galaxy",accountRef:"other",games:[steam(2),{...steam(2),store:"GOG"}]},
  ];
  const view = await scan([{slug:"catalog",products:["custom-steam-1"]}]);
  assert.equal(view.games.length,4);
  assert.equal(view.games.find(x=>x.slug==="local:custom-steam-2").review,false);
  assert.equal(view.games.find(x=>x.slug==="local:custom-steam-3").review,true);
  const checked = view.games.filter(x=>!x.review).map(x=>x.slug);
  const result=library.save(view.localScan,[...checked,"local:custom-steam-999"],new Set(["catalog"]),false);
  assert.equal(result.added.length,2);
  assert.equal(library.list().games.length,3);
  assert.equal((await scan()).games.length,1);
  assert.equal((await scan([],["local:custom-steam-3"])).games.length,0);
  assert.equal(library.undo("bogus"),0);
  assert.equal(library.undo(result.batch),3);
  assert.equal(library.list().games.length,0);
});

test("automatic updates are additive, respect unchecked games, never follow a different account and stop on request",async t=>{
  const {config,library,scan}=fixture(t);
  const source={source:"steam-local",accountRef:"account",games:[steam(1),steam(2),steam(3,true)]};
  config.rows=[source];
  const view=await scan();
  library.save(view.localScan,[view.games[0].slug],new Set(),true);
  source.games=[steam(2),steam(3),steam(4),steam(5,true)];
  source.accountRef="other";
  assert.equal(await library.refresh(),false);
  source.accountRef="account";
  assert.equal(await library.refresh(),true);
  assert.deepEqual(library.list().games.map(g=>g.id),["1","4"]);
  assert.equal(await library.refresh(),false);
  library.stopSync();
  source.games.push(steam(6));
  assert.equal(await library.refresh(),false);
  assert.equal(library.list().syncing,false);
});

test("a changed user cannot save or view a previous preview and a replaced preview cannot be replayed",async t=>{
  const {config,library,scan}=fixture(t);
  config.rows=[{source:"steam-local",games:[steam(2)]}];
  const initial=await scan(), current=await scan();
  assert.throws(()=>library.save(initial.localScan,[],new Set()),/changed/);
  const add=()=>library.save(current.localScan,["local:custom-steam-2"],new Set());
  add();
  config.owner="other";
  assert.equal(library.list().games.length,0);
  assert.throws(add,/changed/);
  config.owner="user";
  assert.equal(library.list().games.length,1);
});

test("an imported Steam manifest stays in Owned after uninstall without claiming a verified license",async t=>{
  const {library,scan}=fixture(t);
  const game={slug:"custom-steam-1234",title:"Steam game"};
  const view=await scan([game]);
  library.save(view.localScan,[game.slug],new Set([game.slug]),true);
  assert.equal((await scan()).games.length,0);
  assert.equal(library.list().games[0].id,"1234");
  assert.equal(library.list().games[0].cached,true);
  assert.equal(library.list().syncing,false);
});

test("only successfully installed games are remembered and Epic suggestions require review",async t=>{
  const {config,library,scan}=fixture(t);
  config.rows=[{source:"epic-reviewed",games:[{store:"Epic",id:"Artifact",title:"A",epicArtifact:"NS:ID:Artifact"}]}];
  const installed=await scan([{slug:"custom-epic-ID"}]);
  assert.equal(installed.games.length,1);
  library.save(installed.localScan,["custom-epic-ID"],new Set(),true);
  assert.equal(library.list().games.length,0);
  const suggested=await scan();
  assert.equal(suggested.games[0].review,true);
  assert.equal(suggested.canSync,false);
});

function words(...values) {
  const out=Buffer.alloc(values.length*4);
  values.forEach((x,i)=>out.writeUInt32LE(x,4*i));
  return out;
}
function index(id,type,version=42) {
  const keys=Buffer.from("appinfo\0common\0type\0name\0");
  const kv=Buffer.concat([Buffer.of(0),words(0),Buffer.of(0),words(1),Buffer.of(1),words(2),
    Buffer.from(type+"\0"),Buffer.of(1),words(3),Buffer.from("Fixture\0"),Buffer.of(8,8)]);
  if(version===41) {
    const record=Buffer.concat([words(id,60+kv.length),Buffer.alloc(60),kv,words(0)]);
    return Buffer.concat([words(0x07564429,1,16+record.length,0),record,words(4),keys]);
  }
  return Buffer.concat([words(0x0756442a,1,0,256,1,16,4,keys.length,kv.length+20,0,0),
    words(id,0,kv.length+20,0),keys,Buffer.alloc(20),kv]);
}
test("Steam v41 and v42 parse only game metadata with matching library folders",()=>{
  const titles=new Map();
  for(const version of [41,42]) readIndex(index(version,"Game",version),new Set([41,42]),titles);
  readIndex(index(1,"DLC"),new Set([1]),titles);
  readIndex(index(2,"Game"),new Set(),titles);
  readIndex(index(3,"Game").subarray(0,100),new Set([3]),titles);
  assert.deepEqual([...titles],[[41,"Fixture"],[42,"Fixture"]]);
});
test("Steam history is specific to the running account and unreadable shards don't block other games",async t=>{
  const {root}=fixture(t);
  const dir = path.join(root,"appcache","librarycache");
  const shards = path.join(root,"appcache","appinfo");
  const account=path.join(root,"userdata","1","config","librarycache");
  for (const folder of [shards,account,path.join(dir,"1"),path.join(dir,"2")]) fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(account,"1.json"),"");
  fs.writeFileSync(path.join(shards,"appinfo_00.vdf"),index(1,"game"));
  fs.writeFileSync(path.join(shards,"appinfo_01.vdf"),index(2,"Game"));
  fs.writeFileSync(path.join(shards,"appinfo_02.vdf"),Buffer.alloc(19,1));
  const options={roots:()=>[dir],active:()=>"76561197960265729"};
  const games=(await steamCache(root,options)).games;
  assert.deepEqual(games.filter(g=>!g.review).map(g=>g.id),["1"]);
  assert.deepEqual(games.filter(g=>g.review).map(g=>g.id),["2"]);
  assert.ok((await steamCache(root,{...options,active:()=>null})).games.every(g=>g.review));
});
