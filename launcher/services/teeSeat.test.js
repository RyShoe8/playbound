const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {teeName,ownSettings,seatEnv}=require("./teeSeat");
const ticket="d".repeat(32);

test("a match gets its own settings and keeps the player's controls",async t=>{
  const {teeSeat}=await import("../../platform/game-host/campaignTee.js");
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"pb-tee-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const system={platform:"linux",home,env:{}},own=ownSettings(system)[1],folder=path.join(home,"match");
  fs.mkdirSync(path.dirname(own),{recursive:true});
  const before='player_name "Ace"\nbind e +hook\n';
  fs.writeFileSync(own,before);
  const env=seatEnv({ticket,folder,...system});
  assert.deepEqual(env,{HOME:folder,XDG_DATA_HOME:path.join(folder,".local","share"),XAUTHORITY:path.join(home,".Xauthority")});
  assert.equal(teeName(ticket),teeSeat(ticket));
  // The game reads from top to bottom, so the last name is the one it uses.
  assert.equal(fs.readFileSync(path.join(env.XDG_DATA_HOME,"teeworlds","settings07.cfg"),"utf8"),before+'player_name "'+teeName(ticket)+'"\n');
  assert.equal(fs.readFileSync(own,"utf8"),before);
  assert.throws(()=>seatEnv({ticket:'x" quit',folder,...system}),/not ready/);
});
test("Windows and macOS each get the one setting the game looks at",t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"pb-tee-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const folder=path.join(home,"match");
  assert.deepEqual(seatEnv({ticket,folder,platform:"win32",home,appData:home}),{APPDATA:folder});
  assert.ok(fs.existsSync(path.join(folder,"Teeworlds","settings07.cfg")));
  assert.deepEqual(seatEnv({ticket,folder,platform:"darwin",home}),{HOME:folder});
  assert.ok(fs.existsSync(path.join(folder,"Library","Application Support","Teeworlds","settings07.cfg")));
});
