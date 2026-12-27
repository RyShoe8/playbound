const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {kartName,ownSettings,seatEnv}=require("./kartSeat");
const ticket="d".repeat(32);

test("a race gets its own profile and keeps the player's controls",async t=>{
  const {kartSeat}=await import("../../platform/game-host/campaignRace.js");
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"pb-kart-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const system={platform:"linux",home,env:{}},own=ownSettings(system),folder=path.join(home,"match");
  fs.mkdirSync(own,{recursive:true});
  fs.writeFileSync(path.join(own,"input.xml"),"<input/>");
  fs.writeFileSync(path.join(own,"players.xml"),"private sign-in");
  assert.deepEqual(seatEnv({ticket,folder,...system}),{SUPERTUXKART_SAVEDIR:folder});
  const settings=path.join(folder,"config-0.10");
  assert.equal(fs.readFileSync(path.join(settings,"input.xml"),"utf8"),"<input/>");
  const players=fs.readFileSync(path.join(settings,"players.xml"),"utf8");
  assert.equal(kartName(ticket),kartSeat(ticket));
  assert.ok(players.includes('<current player="'+kartName(ticket)+'"/>'));
  assert.ok(!players.includes("private")&&!players.includes(ticket));
  // The player's own profile is left alone.
  assert.equal(fs.readFileSync(path.join(own,"players.xml"),"utf8"),"private sign-in");
  assert.throws(()=>seatEnv({ticket:'x"/>',folder,...system}),/not ready/);
});
test("the player's settings are looked for where each system keeps them",()=>{
  assert.equal(ownSettings({platform:"win32",appData:path.join("C:","Roaming")}),path.join("C:","Roaming","supertuxkart","config-0.10"));
  assert.equal(ownSettings({platform:"darwin",home:"/Users/a"}),path.join("/Users/a","Library","Application Support","supertuxkart","config-0.10"));
  assert.equal(ownSettings({platform:"linux",home:"/home/a",env:{XDG_CONFIG_HOME:"/cfg"}}),path.join("/cfg","supertuxkart","config-0.10"));
});
