const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {hogName,hogFolder,seatSettings,hogSeatArgs}=require("./hogSeat");
const ticket="e".repeat(32);

test("the game server makes the same name",async()=>{
  const {hogSeat}=await import("../../platform/game-host/campaignHogs.js");
  assert.equal(hogName(ticket),hogSeat(ticket));
});
test("settings are found on each system",()=>{
  assert.equal(hogFolder({platform:"win32",home:"h",documents:"docs"}),path.join("docs","Hedgewars"));
  assert.equal(hogFolder({platform:"linux",home:"h"}),path.join("h",".hedgewars"));
});
test("the seat's nickname replaces the player's and no password goes along",()=>{
  const text=seatSettings("[video]\nnick=keep\n[net]\nnick=Ace\npasswordhash=abc\nport=1\n",hogName(ticket));
  assert.equal(text,"[video]\nnick=keep\n[net]\nnick="+hogName(ticket)+"\nport=1\n");
  assert.equal(seatSettings("","pb-x"),"\n[net]\nnick=pb-x\n");
});
test("the player's teams come along and their own folder is left alone",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"hogs-")),folder=path.join(root,"seat"),own=path.join(root,".hedgewars");
  try{
    const args=()=>hogSeatArgs({ticket,folder,playerName:"Ace [x]",platform:"linux",home:root});
    assert.deepEqual(args(),["--config-dir="+folder]);
    assert.deepEqual(fs.readdirSync(path.join(folder,"Teams")),["Ace x.hwt"]);
    fs.mkdirSync(path.join(own,"Teams"),{recursive:true});
    fs.writeFileSync(path.join(own,"Teams","Mine.hwt"),"[Team]");
    fs.writeFileSync(path.join(own,"settings.ini"),"[net]\nnick=Ace\n");
    args();
    assert.deepEqual(fs.readdirSync(path.join(folder,"Teams")),["Mine.hwt"]);
    assert.match(fs.readFileSync(path.join(folder,"settings.ini"),"utf8"),/nick=pb-/);
    assert.equal(fs.readFileSync(path.join(own,"settings.ini"),"utf8"),"[net]\nnick=Ace\n");
    assert.throws(()=>hogSeatArgs({ticket:"x",folder,platform:"linux",home:root}));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
