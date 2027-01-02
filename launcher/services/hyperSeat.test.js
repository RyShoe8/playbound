const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {hyperSeed,hyperFolder,hyperSeatArgs}=require("./hyperSeat");
const ticket="e".repeat(32);

test("a match gets its own key and keeps the player's settings",async t=>{
  const host=await import("../../platform/game-host/campaignHyper.js");
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"pb-hyper-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const system={platform:"linux",home,env:{}},own=hyperFolder(system),folder=path.join(home,"match"),user=path.join(folder,"user");
  for(const dir of ["conf.d",".keys"])fs.mkdirSync(path.join(own,dir),{recursive:true});
  fs.writeFileSync(path.join(own,"runtime_prefs.json"),'{"client":{"nickname":"Ace"}}');
  fs.writeFileSync(path.join(own,"conf.d","keys.json"),"{}");
  fs.writeFileSync(path.join(own,"conf.d","private.json"),"{}");
  fs.writeFileSync(path.join(own,".keys","account.key"),"mine");
  fs.mkdirSync(path.join(user,"conf.d"),{recursive:true});
  fs.writeFileSync(path.join(user,"conf.d","old.json"),"{}");
  assert.deepEqual(hyperSeatArgs({ticket,folder,playerName:"Ace on PlayBound",...system}),
    ["--appdata-dir",folder,"--apply-config",path.join(folder,"playbound.json")]);
  assert.equal(hyperSeed(ticket),host.hyperSeed(ticket).toString("hex"));
  assert.equal(fs.readFileSync(path.join(user,".keys","account.key"),"utf8"),"hypersomnia-key-v1:"+hyperSeed(ticket)+"\n");
  assert.match(fs.readFileSync(path.join(user,"runtime_prefs.json"),"utf8"),/Ace/);
  assert.deepEqual(fs.readdirSync(path.join(user,"conf.d")).sort(),["00-playbound-name.json","keys.json"]);
  assert.equal(fs.readFileSync(path.join(own,".keys","account.key"),"utf8"),"mine");
  assert.throws(()=>hyperSeatArgs({ticket:"x\n",folder,...system}),/not ready/);
});
test("a player who never opened the game can still join",t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"pb-hyper-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  for(const platform of ["win32","darwin"]){
    hyperSeatArgs({ticket,folder:path.join(home,platform),platform,home,documents:home});
    assert.ok(fs.existsSync(path.join(home,platform,"user",".keys","account.key")));
  }
  assert.equal(hyperFolder({platform:"win32",home:"/h",documents:"/d"}),path.join("/d","My Games","Hypersomnia","user"));
});
