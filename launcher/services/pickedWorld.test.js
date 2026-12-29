const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {createSaveOperations} = require("./saveOperations");
const {createSaveData} = require("./SaveData");
const {createCloudSaves} = require("./CloudSaves");
const {readWorld} = require("./pickedWorld");
const game = turnNumber => JSON.stringify({turnNumber, players:[{}],unitPrototypes:[{}],
  map:{tilesWide:10,tilesTall:4,tiles:[{}]}});
const train = Buffer.from("UC\0" + "FreeTrain.Core".padEnd(128,"-"));

for (const slug of ["marble-blast","norco-act-one","wings-of-dawn"]) {
  test(slug+" rejects unrelated data and exports separately",async t=>{
    const {root,picker,ops}=await fixture(t,slug);
    const gold=slug==="marble-blast", demo=slug==="norco-act-one";
    const dir=path.join(root,gold?"marble/client":demo?"norco":"data/players");
    await fs.mkdir(dir,{recursive:true});
    picker.saveDir=()=>dir;
    const file=path.join(dir,gold?"prefs.cs":demo?"s_0":"Pilot.WoD.csg");
    const choose=()=>ops.choose(slug,"official","pick");
    picker.pick=async()=>path.join(root,"settings.json");
    await assert.rejects(choose());
    picker.pick=async()=>file;
    await fs.writeFile(file,"");
    await assert.rejects(choose());
    const progress=gold?'$pref::HighScoresMarbleDataMissionsBeginner1mis0 = "1234\\tAmy";\n$pref::LevelTime1 = 500;\n':
      demo?'{"progress":"demo"}':"CSG_\x08".padEnd(128,"a");
    await fs.writeFile(file,progress+(gold?'$pref::token = "SIBLING_SECRET";\n$pref::LevelTime1 = "100"; exec("SIBLING_SECRET");\n':""));
    if (!gold && !demo) {
      await fs.writeFile(path.join(root,"Fs2_open_Wings_of_Dawn-EX17-SSE2.exe"),"");
      await assert.rejects(choose(),/not found/);
      const vp=Buffer.alloc(17+3*44);
      vp.write("VPVP");vp.writeUInt32LE(2,4);vp.writeUInt32LE(17,8);vp.writeUInt32LE(3,12);
      ["data","missions","WoD.fc2"].forEach((name,i)=>vp.write(name,25+44*i));
      vp.writeUInt32LE(16,105);vp.writeUInt32LE(1,109);
      await fs.writeFile(path.join(root,"mod.vp"),vp);
    }
    await choose();
    await ops.captureLaunch(slug);
    const after=await ops.afterPlay(slug);
    if (demo) {
      assert.equal(after.status,"no-saves");
      assert.equal((await ops.upload(slug)).status,"uploaded");
    } else assert.equal(after.cloudStatus,"uploaded");
    await fs.writeFile(file,"current");
    const result=await ops.download(slug);
    assert.equal(path.basename(result.copyName),gold?"MarbleBlast-scores.txt":demo?"s_0":"Recovered.csg");
    assert.equal(await fs.readFile(path.join(root,result.copyName),"utf8"),progress);
    assert.equal(await fs.readFile(file,"utf8"),"current");
  });
}

test("Poco links the Steam game folder only and recovers an isolated copy",async t=>{
  const slug="poco";
  const {root,picker,ops}=await fixture(t,slug);
  const folder=path.join(root,"Micah Boursier","Poco");
  await fs.mkdir(folder,{recursive:true});
  picker.saveDir=()=>folder;
  picker.assertClosed=async()=>{};
  picker.pickFolder=async()=>path.dirname(folder);
  const link=()=>ops.choose(slug,"official","pick");
  await assert.rejects(link(),/Micah Boursier/);
  picker.pickFolder=async()=>folder;
  await fs.writeFile(path.join(folder,"Player.log"),"SIBLING_SECRET");
  await fs.writeFile(path.join(folder,"settings.json"),"SIBLING_SECRET");
  await assert.rejects(link(),/No supported/);
  const file=path.join(folder,"save1.json");
  await fs.writeFile(file,'{"chapter":2}');
  await link();
  await ops.upload(slug);
  await fs.writeFile(file,'{"chapter":3}');
  const result=await ops.download(slug);
  const copy=path.join(root,result.copyName);
  assert.deepEqual(await fs.readdir(copy),["save1.json"]);
  assert.equal(await fs.readFile(path.join(copy,"save1.json"),"utf8"),'{"chapter":2}');
  assert.equal(await fs.readFile(file,"utf8"),'{"chapter":3}');
  await fs.writeFile(path.join(folder,"token.json"),"SIBLING_SECRET");
  await assert.rejects(ops.upload(slug),/Unsupported file/);
  picker.saveDir=()=>path.dirname(folder);
  await assert.rejects(ops.upload(slug),/Micah Boursier/);
});

test("Act One supports folder slots and excludes neighboring full-game saves",async t=>{
  const slug="norco-act-one";
  const {root,picker,ops}=await fixture(t,slug);
  const slot=path.join(root,"s_2");
  await fs.mkdir(slot);
  picker.saveDir=()=>root;
  picker.pick=async()=>slot;
  picker.assertClosed=async()=>{};
  await fs.writeFile(path.join(root,"auto"),"SIBLING_SECRET");
  await fs.writeFile(path.join(slot,"progress.gorsave"),"demo");
  await ops.choose(slug,"official","pick");
  await ops.upload(slug);
  const result=await ops.download(slug);
  assert.equal(await fs.readFile(path.join(root,result.copyName,"progress.gorsave"),"utf8"),"demo");
  await fs.writeFile(path.join(slot,"run.cmd"),"bad");
  await assert.rejects(ops.upload(slug),/Unsupported file/);
});

test("recovery rejects altered score text and foreign campaign headers",async t=>{
  const {root}=await fixture(t,"marble-blast");
  const file=path.join(root,"world.scores");
  await fs.writeFile(file,'$pref::LevelTime1 = 500;\nexec("bad");\n');
  await assert.rejects(readWorld("marble-blast",file,false,null,true),/invalid backup/);
  const csg=path.join(root,"world.csg");
  await fs.writeFile(csg,"PLR_".padEnd(128,"x"));
  await assert.rejects(readWorld("wings-of-dawn",csg,false,null,true),/campaign/);
});

test("Containment requires a matching v1.3 install and exports only an isolated DAT copy",async t=>{
  const slug="resident-evil-containment";
  const {root}=await fixture(t,slug);
  const dir=path.join(root,"Data","savedata","episode2");
  await fs.mkdir(dir,{recursive:true});
  const file=path.join(dir,"savedat1.dat");
  await fs.writeFile(file,Buffer.alloc(1024,7));
  await fs.writeFile(path.join(root,"Data","REC.exe"),Buffer.alloc(3416064));
  await assert.rejects(readWorld(slug,file,false,root),/reviewed/);
  await assert.rejects(readWorld(slug,path.join(dir,"config.ini"),false,root),/savedatN/);
  await assert.rejects(readWorld(slug,path.join(dir,"..","episode9","savedat1.dat"),false,root),/savedatN/);
  const stage=path.join(root,"world.rec");
  await fs.copyFile(file,stage);
  assert.deepEqual((await readWorld(slug,stage,false,null,true)).bytes,await fs.readFile(file));
  assert.equal(require("./campaignSlots").recoveryName(slug,"rec"),"Recovered-slot.dat");
  await fs.writeFile(stage,"MZ".padEnd(256));
  await assert.rejects(readWorld(slug,stage,false,null,true),/Invalid/);
});

async function fixture(t, slug) {
  const root = await fs.mkdtemp(path.join(require("os").tmpdir(),"pb-pick-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const file = path.join(root, slug === "freetrain" ? "My railroad.ftgd" : "My civilization.json");
  await fs.writeFile(file,slug === "freetrain" ? train : game(1));
  await fs.writeFile(path.join(root,"settings.json"),"SIBLING_SECRET");
  const saveData = createSaveData({snapshotRoot:path.join(root,"history")});
  let settings = {launcherToken:"first"};
  const context = {installDir:root,platform:"win32",fixes:{saves:{win32:{
    path:{directory:{requires:"picked-world",game:slug},notice:"pick"}, verified:"fixture"}}}};
  const blobs = new Map(), remotes = new Map();
  const response = body=>({ok:true,json:async()=>body});
  const oldFetch = global.fetch;
  t.after(()=>{global.fetch=oldFetch;});
  global.fetch=async (url,init)=>{
    if (init?.method==="PUT") { blobs.set(url,init.body);return response({}); }
    return {ok:true,arrayBuffer:async()=>blobs.get(url)};
  };
  const cloudSaves=createCloudSaves({saveData,fsp:fs,path,tempDir:()=>root,apiBase:()=>"https://mock.invalid",
    authedFetch:async (url,init={})=>{
      const key=url.split("/download")[0];
      const snapshotId=remotes.get(key);
      if (init.method==="POST") {
        const id=JSON.parse(init.body).snapshotId;
        remotes.set(key,id);
        return response({uploadUrl:"https://mock.invalid/"+id});
      }
      if (url.includes("/download")) return response({snapshotId,downloadUrl:"https://mock.invalid/"+snapshotId});
      return response({snapshots:snapshotId?[{snapshotId,uploadedAt:new Date().toISOString()}]:[]});
    },
    zipDir:async(src,dest)=>{
      const files={};
      for(const name of await fs.readdir(src))files[name]=(await fs.readFile(path.join(src,name))).toString("base64");
      assert.equal(Object.keys(files).length,2);
      assert.ok(Object.keys(files).every(k=>k===".playbound-snapshot.json" || /^world\.(json|ftgd|story|scores|csg|act(?:auto|s_[012])|xml|sav|pbworld|simon[0-3])$/.test(k)));
      for (const bytes of Object.values(files)) {
        assert.ok(!Buffer.from(bytes,"base64").includes("SIBLING_SECRET"));
        assert.ok(!Buffer.from(bytes,"base64").includes(path.basename(file)));
      }
      await fs.writeFile(dest,JSON.stringify(files));
    },
    unzip:async(src,dest)=>{
      for (const [name,bytes] of Object.entries(JSON.parse(await fs.readFile(src,"utf8"))))
        await fs.writeFile(path.join(dest,name),Buffer.from(bytes,"base64"));
    }});
  const picker={pick:async()=>file,destination:async()=>root,tempDir:()=>root};
  const ops=createSaveOperations({saveData,cloudSaves,contextFor:()=>context,worldPicker:picker,
    loadSettings:()=>structuredClone(settings),saveSettings:s=>{settings=s;}});
  return {ops,file,root,picker,remotes,changeLink:name=>{Object.values(settings.worldPicks)[0].files[1]=name;},switchUser:()=>{settings.launcherToken="second";}};
}

test("Spacemen rechecks stale link ownership before sync and upload", async t=>{
  const slug="unfortunate-spacemen";
  const {root,picker,ops,changeLink}=await fixture(t,slug);
  picker.saveDir=()=>root;
  picker.steamOwner=()=>"123";
  const own=path.join(root,"PlayerProgression_76561197960265851.sav");
  await fs.writeFile(own,"GVAS".padEnd(64,"x"));
  picker.pick=async()=>own;
  await ops.choose(slug,"official","pick");
  for (const file of ["PlayerProgression_76561197960265852.sav","PlayerProgression_123.sav","Spaceman_Customization_76561197960265851.sav"]) {
    changeLink(path.join(root,file));
    await assert.rejects(ops.syncStatus(slug),/Steam account/);
    await assert.rejects(ops.upload(slug),/Steam account/);
  }
});

for (const slug of ["castlevania-revamped","unfortunate-spacemen"]) {
  test(slug + " limits automatic backup to a linked file and recovers separately",async t=>{
    const {root,picker,ops}=await fixture(t,slug);
    const simon=slug==="castlevania-revamped";
    const dir=path.join(root,"profile");
    await fs.mkdir(dir);
    picker.saveDir=()=>dir;
    const choose=()=>ops.choose(slug,"official","pick");
    picker.steamOwner=()=>"123";
    const name=simon?"Simon2.sav":"PlayerProgression_76561197960265851.sav";
    const file=path.join(dir,name);
    picker.pick=async()=>path.join(root,name);
    await assert.rejects(choose(),/save folder/);
    if (!simon) {
      picker.pick=async()=>path.join(dir,"PlayerProgression_76561197960265852.sav");
      await assert.rejects(choose(),/Steam account/);
    }
    for (const bad of simon?["Castlevania_Options.sav","UNI_Simon2.sav","Simon3.sav"]:["Settings.sav","Credentials.sav","game.ini"]) {
      picker.pick=async()=>path.join(dir,bad);
      await assert.rejects(choose());
    }
    picker.pick=async()=>file;
    await fs.writeFile(file, "bad");
    await assert.rejects(choose());
    const bytes=(simon?"Simon":"GVAS").padEnd(500,"x");
    await fs.writeFile(file,bytes);
    await fs.writeFile(path.join(dir,"Other.sav"),"SIBLING_SECRET");
    await choose();
    await ops.captureLaunch(slug);
    assert.equal((await ops.afterPlay(slug)).cloudStatus,"uploaded");
    await fs.writeFile(file,"current");
    picker.destination=async()=>dir;
    const result=await ops.download(slug);
    assert.equal(path.basename(result.copyName),name);
    assert.equal(await fs.readFile(path.join(dir,result.copyName),"utf8"),bytes);
    if (!simon) {
      await ops.captureLaunch(slug);
      picker.steamOwner=()=>"124";
      await assert.rejects(ops.afterPlay(slug),/Account or world changed/);
      assert.equal((await ops.list(slug)).world.name,null);
    }
    assert.equal(await fs.readFile(file,"utf8"),"current");
  });
}

const folders = require("./worldFolders");
const worlds = [
  ["minecraft", ["level.dat","region/r.-1.0.mca","DIM-1/poi/r.0.0.mca","data/map_1.dat"]],
  ["minecraft", ["level.dat","dimensions/minecraft/overworld/region/r.0.0.mca",
    "dimensions/minecraft/the_nether/data/minecraft/raids.dat","data/minecraft/maps/1.dat",
    "players/data/00000000-0000-0000-0000-000000000001.dat"]],
  ["minecraft", ["level.dat","levelname.txt","db/CURRENT","db/MANIFEST-000002","db/000004.ldb"]],
  ["gemrb", ["BALDUR.GAM","BALDUR.SAV","BALDUR.BMP","PORTRT0.BMP","WORLDMAP.WMP"]],
  ["veloren", ["meta.ron","map.bin","saves/db.sqlite","terrain/chunk_-1_2.dat"]],
  ["dont-starve-together", ["Master/save/shardindex","Master/save/session/DEADBEEF/0000000001","Caves/save/shardindex","Caves/save/session/ABCD/0000000004.meta","Caves/save/session/ABCD/0000000004"]],
];
for (const [slug,files] of worlds) {
  test(slug+" "+files[1]+" selected folder round-trips without replacing live files",async t=>{
    const {root,picker,ops,switchUser}=await fixture(t,slug);
    const dir=path.join(root,"player");
    for(const name of files){
      const file=path.join(dir,name);
      await fs.mkdir(path.dirname(file),{recursive:true});
      await fs.writeFile(file,name);
    }
    if(slug==="dont-starve-together") {
      await fs.writeFile(path.join(dir,"cluster_token.txt"),"SIBLING_SECRET");
      await fs.writeFile(path.join(dir,"Master","server.ini"),"SIBLING_SECRET");
    }
    picker.pickFolder=async()=>dir;
    picker.assertClosed=async()=>{throw Error("still running")};
    await ops.choose(slug,"official","pick");
    assert.equal((await ops.list(slug)).world.folder,true);
    await assert.rejects(ops.snapshot(slug),/still running/);
    picker.assertClosed=async()=>{};
    await ops.captureLaunch(slug);
    assert.equal((await ops.afterPlay(slug)).cloudStatus,"uploaded");
    await fs.writeFile(path.join(dir,files[0]),"current");
    const result=await ops.download(slug);
    for(const name of files)assert.equal(await fs.readFile(path.join(root,result.copyName,name),"utf8"),name);
    assert.equal(await fs.readFile(path.join(dir,files[0]),"utf8"),"current");
    await assert.rejects(fs.stat(path.join(root,result.copyName,"cluster_token.txt")));
    await ops.captureLaunch(slug);
    switchUser();
    await assert.rejects(ops.afterPlay(slug),/Account or world changed/);
  });
}
test("folder rules refuse partial worlds, database journals, links and changes",async t=>{
  const {root}=await fixture(t,"veloren");
  const dir=path.join(root,"world");
  await fs.mkdir(path.join(dir,"saves"),{recursive:true});
  const file=path.join(dir,"map.bin");
  const check=()=>folders.scan("veloren",dir,async()=>{});
  await assert.rejects(check(),/Incomplete/);
  for(const name of ["saves/db.sqlite","meta.ron","map.bin","saves/db.sqlite-wal"]) await fs.writeFile(path.join(dir,name),"x");
  await assert.rejects(check(),/Unsupported/);
  await fs.unlink(path.join(dir,"saves/db.sqlite-wal"));
  await fs.link(file,path.join(root,"copy"));
  await assert.rejects(check(),/regular/);
  await fs.unlink(path.join(root,"copy"));
  let n=0;
  await assert.rejects(folders.pack("veloren",dir,path.join(root,"world.pbworld"),async()=>{},async()=>{
    if (++n===2) await fs.writeFile(file,"changed");
  }),/changed/);
});
test("reject corrupt content, traversal, duplicate entries and mismatched games",async t=>{
  const {root}=await fixture(t,"gemrb");
  const file=path.join(root,"world.pbworld");
  const recover=()=>folders.recover("gemrb",file,root,async()=>{},()=>{});
  for(const [slug,names] of [["minecraft",["BALDUR.GAM","BALDUR.SAV"]],["gemrb",["../BALDUR.GAM","BALDUR.SAV"]],
    ["gemrb",["BALDUR.GAM","BALDUR.SAV","baldur.sav"]],["gemrb",["BALDUR.GAM","BALDUR.SAV"]]]){
    const entries=names.map(name=>({name,size:1,digest:"0".repeat(64)}));
    const table=Buffer.from(JSON.stringify({slug,files:entries,version:1}));
    const end=Buffer.alloc(4);end.writeUInt32LE(table.length);
    await fs.writeFile(file,Buffer.concat([Buffer.alloc(names.length),table,end]));
    await assert.rejects(recover());
    assert.equal((await fs.readdir(root)).some(f=>f.startsWith("PlayBound-")),false);
  }
});

test("GOG Shock Troopers requires progress and exports to a new folder",async t=>{
  const slug="shock-troopers";
  const {root,picker,ops}=await fixture(t,slug);
  const profile=path.join(root,"shocktro");
  picker.shockDir=()=>profile;
  await fs.mkdir(profile);
  const file=path.join(profile,"UserDefault.xml");
  const choose=()=>ops.choose(slug,"official","pick");
  picker.pick=async()=>path.join(root,"UserDefault.xml");
  await assert.rejects(choose(),/shocktro folder/);
  picker.pick=async()=>file;
  for(const bad of ["<root><setting>1</setting></root>","<!DOCTYPE root><root/>","<root><newHighScore>123</newHighScore></root>"]){
    await fs.writeFile(file,bad);
    await assert.rejects(choose(),/progress/);
  }
  const xml="<userDefaultRoot><newHighScore>1000</newHighScore><specialWeaponUsed>3</specialWeaponUsed></userDefaultRoot>";
  await fs.writeFile(file,xml);
  await choose();
  await ops.captureLaunch(slug);
  assert.equal((await ops.afterPlay(slug)).cloudStatus,"uploaded");
  await fs.writeFile(file,"current");
  picker.destination=async()=>profile;
  const result=await ops.download(slug);
  assert.match(result.copyName,/^PlayBound-ShockTroopers-/);
  assert.equal(await fs.readFile(path.join(profile,result.copyName),"utf8"),xml);
  assert.equal(await fs.readFile(file,"utf8"),"current");
});

test("GTA Legacy scopes picks to Story Mode and exports without overwriting",async t=>{
  const slug="grand-theft-auto-v-legacy";
  const {ops,root,picker}=await fixture(t,slug);
  picker.profiles=()=>path.join(root,"GTA V","Profiles");
  const profile=path.join(picker.profiles(),"abcdef01");
  await fs.mkdir(profile,{recursive:true});
  const original=Buffer.alloc(200000,12);
  const choose=()=>ops.choose(slug,"official","pick");
  for (const f of [path.join(root,"SGTA50000"),path.join(profile,"SGTA50000.bak"),path.join(profile,"SGTA50016")]){
    await fs.writeFile(f,original);
    picker.pick=async()=>f;
    await assert.rejects(choose(),/Legacy profile/);
  }
  const file=path.join(profile,"SGTA50015");
  await fs.writeFile(file,original);
  picker.pick=async()=>file;
  await assert.rejects(ops.choose(slug,"fivem","pick"),/unavailable/);
  await choose();
  await ops.captureLaunch(slug);
  assert.equal((await ops.afterPlay(slug)).cloudStatus,"uploaded");
  await fs.writeFile(path.join(profile,"SGTA50000"),"existing");
  picker.destination=async()=>profile;
  const result=await ops.download(slug);
  assert.match(result.copyName,/^PlayBound-GTAV-/);
  assert.deepEqual(await fs.readFile(path.join(profile,result.copyName)),original);
  assert.equal(await fs.readFile(path.join(profile,"SGTA50000"),"utf8"),"existing");
});

for (const slug of ["openciv3","freetrain"]) test(slug+" isolates snapshots and recovers copies locally and across devices",async t=>{
  const {ops,file,root,picker,remotes,switchUser}=await fixture(t,slug);
  const choose=action=>ops.choose(slug,"official",action);
  const original=await fs.readFile(file);
  assert.equal((await ops.list(slug)).world.name,null);
  await assert.rejects(choose(file),/Invalid world slot/);
  await choose("pick");
  await ops.captureLaunch(slug);
  const result=await ops.afterPlay(slug);
  assert.equal(result.cloudStatus,"uploaded");
  assert.equal(remotes.size,1);
  const [snap]=(await ops.list(slug)).snapshots;
  await choose(2);
  assert.equal((await ops.list(slug)).snapshots.length,0);
  assert.equal((await ops.syncStatus(slug)).remote,null);
  await assert.rejects(ops.restore(slug,"official",snap.id));
  await choose(1);
  await fs.writeFile(file,"do not replace");
  const local=await ops.restore(slug,"official",snap.id);
  assert.deepEqual(await fs.readFile(path.join(root,local.copyName)),original);
  await choose("unlink");
  assert.equal((await ops.syncStatus(slug)).decision.action,"download");
  // A new device has no local snapshot directory or linked file.
  await fs.rm(path.join(root,"history"),{recursive:true,force:true});
  assert.equal((await ops.list(slug)).snapshots.length,0);
  const cloud=await ops.download(slug);
  assert.deepEqual(await fs.readFile(path.join(root,cloud.copyName)),original);
  assert.notEqual(cloud.copyName,local.copyName);
  assert.equal(await fs.readFile(file,"utf8"),"do not replace");
  assert.equal(await fs.readFile(path.join(root,"settings.json"),"utf8"),"SIBLING_SECRET");
  picker.destination=async()=>null;
  assert.equal((await ops.restore(slug,"official",snap.id)).status,"cancelled");
  await fs.writeFile(file,original);
  await choose("pick");
  await ops.captureLaunch(slug);
  await choose(3);
  await assert.rejects(ops.afterPlay(slug),/changed/);
  await choose(1);
  await ops.captureLaunch(slug);
  switchUser();
  await assert.rejects(ops.afterPlay(slug),/changed/);
  assert.equal((await ops.list(slug)).world.name,null);
  assert.equal((await ops.list(slug)).snapshots.length,0);
  assert.ok(!(await fs.readdir(root)).some(n=>n.startsWith("pb-world-")));
});
test("cancelled and stale pickers never link or upload another account's world",async t=>{
  const {ops,picker,switchUser,file,remotes}=await fixture(t,"openciv3");
  picker.pick=async()=>null;
  assert.equal((await ops.choose("openciv3","official","pick")).status,"cancelled");
  picker.pick=async()=>{switchUser();return file;};
  await assert.rejects(ops.choose("openciv3","official","pick"),/changed/);
  assert.equal((await ops.list("openciv3")).world.name,null);
  assert.equal((await ops.upload("openciv3")).status,"no-saves");
  assert.equal(remotes.size,0);
});

test("reject unrelated JSON, incorrect formats, hard links and incomplete saves",async t=>{
  const {file,root,ops}=await fixture(t,"openciv3");
  const linked=path.join(root,"hardlink.json");
  await fs.link(file,linked);
  await assert.rejects(readWorld("openciv3",file));
  await fs.unlink(linked);
  await fs.writeFile(file,'{"settings":true}');
  await assert.rejects(ops.choose("openciv3","official","pick"),/OpenCiv3/);
  await assert.rejects(readWorld("freetrain",file));
  const other=path.join(root,"bad.ftgd");
  await fs.writeFile(other,"UC");
  await assert.rejects(readWorld("freetrain",other));
});

const demoSlug = "blue-revolver-demo";
const scoreRow = '{clear=false,name="B!R",noDeath=false,score=123456}';
const scoreboard = n => "{\n scoreboard={\n" + Array(n).fill(scoreRow).join(",\n") + "\n }\n}";
test("demo score backup sends data only and exports a separate validated scoreboard", async t => {
  const {root,picker,ops} = await fixture(t, demoSlug);
  const dir = path.join(root, "blue-revolver-v05");
  await fs.mkdir(dir);
  const save = path.join(dir, "save.lua");
  const choose = () => ops.choose(demoSlug,"official","pick");
  picker.pick = async () => path.join(dir, "config.lua");
  await assert.rejects(choose(), /save.lua/);
  picker.pick = async () => path.join(root, "blue-revolver-double-action", "save.lua");
  await assert.rejects(choose(), /blue-revolver-v05/);
  picker.pick = async () => save;
  await fs.writeFile(save, scoreboard(5));
  const original = await readWorld(demoSlug,save);
  assert.equal(original.ext, "scores");
  assert.deepEqual(JSON.parse(original.bytes), Array(5).fill({name:"B!R",score:123456,clear:false,noDeath:false}));
  await assert.rejects(ops.choose(demoSlug, "other", "pick"), /unavailable/);
  await choose();
  await ops.captureLaunch(demoSlug);
  await fs.writeFile(save,scoreboard(6));
  assert.equal((await ops.afterPlay(demoSlug)).cloudStatus,"uploaded");
  await fs.writeFile(save, "current");
  const restored = await ops.download(demoSlug);
  assert.equal(path.basename(restored.copyName), "Recovered-scores.txt");
  const text = await fs.readFile(path.join(root,restored.copyName), "utf8");
  assert.equal(await fs.readFile(save,"utf8"), "current");
  await fs.writeFile(save, text);
  assert.deepEqual(JSON.parse((await readWorld(demoSlug,save)).bytes), Array(6).fill({name:"B!R",score:123456,clear:false,noDeath:false}));
});

test("score backups refuse unrelated data, executable expressions and tampered cloud rows", async t => {
  const {root} = await fixture(t, demoSlug);
  const dir = path.join(root, "blue-revolver-v05");
  await fs.mkdir(dir);
  const file = path.join(dir, "save.lua");
  const data = scoreboard(5);
  for (const bad of [scoreboard(4), scoreboard(7), data + " print(1)", data.replace("123456","1+2"),
    data.replace("B!R","USER"), data.replace("clear=false","clear=true,clear=false"),
    data.replace("noDeath=false","noDeath=false,config=true"), data.replace("scoreboard","settings")]) {
    await fs.writeFile(file,bad);
    await assert.rejects(readWorld(demoSlug,file), /scoreboard/);
  }
  await fs.writeFile(file,data);
  const stage = path.join(root,"world.scores");
  const json = (await readWorld(demoSlug,file)).bytes.toString();
  for (const bad of [data, json.replace("B!R","A{}"), json.replace("123456","-1"), json.replace("123456","0,\"other\":true")]) {
    await fs.writeFile(stage,bad);
    await assert.rejects(readWorld(demoSlug,stage,false,null,true));
  }
});

test("disk score backup only sends validated rows and rebuilds a separate local disk", async t => {
  const slug = "1942";
  const {root,picker,ops,switchUser} = await fixture(t,slug);
  const {tables} = require("./scoreTable");
  const {recover,project} = require("./diskScores");
  const format = tables.get(slug);
  // Use an invented disk in place of third-party game content.
  const empty = Buffer.alloc(format.size);
  empty.write("SIBLING_SECRET");
  const digest = require("node:crypto").createHash("sha256").update(empty.subarray(0,format.offset))
    .update(empty.subarray(format.offset+145)).digest("hex");
  assert.throws(()=>project(empty,format), /does not match/);
  const synthetic = {...format,digest};
  tables.set(slug,synthetic);
  t.after(()=>tables.set(slug,format));
  const rows = Array.from({length:5}, (_,i)=>({score:2400-i, name:"PLAYER  ", stage:32-i}));
  rows[1].name = "A[B\\C D_";
  const backup = Buffer.from(JSON.stringify(rows));
  const source = recover(empty,synthetic,backup);
  assert.equal(source.readUInt32BE(format.offset),2400);
  assert.equal(source.toString("latin1",format.offset+20,format.offset+45),"TOP     2400 PLAYER   32\xff");
  assert.equal(source.toString("latin1",format.offset+45,format.offset+70),"2ND     2399 A[B\\C D_ 31\xff");
  const original = require("node:crypto").createHash("sha256").update(source).digest("hex");
  assert.throws(()=>project(source,{...synthetic,original}), /No new scores/);
  const file = path.join(root,"score.ADF");
  await fs.writeFile(file,source);
  picker.pick = async()=>file;
  assert.deepEqual((await readWorld(slug,file)).bytes,backup);
  await ops.choose(slug,"official","pick");
  assert.equal((await ops.upload(slug)).status,"uploaded");
  const damaged = Buffer.from(source);
  damaged[format.offset+3] ^= 1;
  await fs.writeFile(file,damaged);
  await assert.rejects(ops.upload(slug), /Invalid floppy/);
  damaged[0] ^= 1;
  await fs.writeFile(file,damaged);
  await assert.rejects(ops.download(slug), /does not match/);
  picker.pick = async()=>null;
  assert.equal((await ops.download(slug)).status,"cancelled");
  const other = path.join(root,"original.adf");
  await fs.writeFile(other,empty);
  picker.pick = async()=>other;
  const result = await ops.download(slug);
  assert.equal(path.basename(result.copyName),"Recovered.adf");
  assert.deepEqual(await fs.readFile(path.join(root,result.copyName)),source);
  assert.deepEqual(await fs.readFile(other),empty);
  assert.deepEqual(await fs.readFile(file),damaged);
  const stage = path.join(root,"world.scores");
  for (const change of [{score:-1}, {stage:33}, {name:"<script>"}, {extra:true}, {score:0}]) {
    await fs.writeFile(stage, JSON.stringify([{...rows[0],...change},...rows.slice(1)]));
    await assert.rejects(readWorld(slug,stage,false,null,true), /Invalid floppy/);
  }
  picker.pick = async()=>{switchUser();return other;};
  await assert.rejects(ops.download(slug), /Account or world changed/);
});
