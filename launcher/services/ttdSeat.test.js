const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {ttdName,ttdFolders,ttdSeatArgs}=require("./ttdSeat");
const ticket="e".repeat(32);

test("a match gets its own settings and keeps the player's",async t=>{
  const {ttdSeat}=await import("../../platform/game-host/campaignTtd.js");
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"pb-ttd-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const system={platform:"linux",home,env:{}},own=ttdFolders(system)[1],folder=path.join(home,"match"),read=(...p)=>fs.readFileSync(path.join(...p),"utf8");
  fs.mkdirSync(own,{recursive:true});
  fs.writeFileSync(path.join(own,"openttd.cfg"),"[version]\nini_version = 8\n[misc]\nfullscreen = true\n");
  fs.writeFileSync(path.join(own,"private.cfg"),"[network]\nclient_name = Ace\nlast_joined = x\n");
  fs.writeFileSync(path.join(own,"hotkeys.cfg"),"keys");
  fs.writeFileSync(path.join(own,"secrets.cfg"),"private");
  assert.deepEqual(ttdSeatArgs({ticket,folder,...system}),["-c",path.join(folder,"openttd.cfg")]);
  assert.equal(ttdName(ticket),ttdSeat(ticket));
  assert.equal(read(folder,"private.cfg"),"[network]\nclient_name = "+ttdName(ticket)+"\nlast_joined = x\n");
  assert.match(read(folder,"openttd.cfg"),/fullscreen = true/);
  assert.equal(read(folder,"hotkeys.cfg"),"keys");
  assert.ok(!fs.existsSync(path.join(folder,"secrets.cfg")));
  assert.match(read(own,"private.cfg"),/client_name = Ace/);
  assert.throws(()=>ttdSeatArgs({ticket:"x\n",folder,...system}),/not ready/);
});
test("a player who never opened the game can still join",t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"pb-ttd-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const folder=path.join(home,"match");
  ttdSeatArgs({ticket,folder,platform:"win32",home,documents:home});
  // Settings with no version number still hold the name themselves.
  assert.match(fs.readFileSync(path.join(folder,"openttd.cfg"),"utf8"),new RegExp("client_name = "+ttdName(ticket)));
});
test("each system keeps its settings where OpenTTD looks",()=>{
  assert.deepEqual(ttdFolders({platform:"win32",home:"/h",documents:"/d"}),[path.join("/d","OpenTTD")]);
  assert.deepEqual(ttdFolders({platform:"darwin",home:"/h"}),[path.join("/h","Documents","OpenTTD")]);
});
