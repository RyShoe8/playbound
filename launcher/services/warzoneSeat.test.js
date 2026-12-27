"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {seatKey,seatLaunch}=require("./warzoneSeat");
const ticket="a".repeat(32),join={host:"100.64.0.3",port:2100};

test("the game host derives the same key from a ticket",async()=>{
  const {warzoneSeatKey}=await import("../../platform/game-host/campaignDuels.js");
  for(const code of [ticket,"0123456789abcdef".repeat(2)])assert.equal(seatKey(code).open,warzoneSeatKey(code));
  assert.equal(Buffer.from(seatKey(ticket).secret,"base64").length,64);
  assert.throws(()=>seatKey("../x"));
});
test("a campaign seat keeps the player's settings and leaves their own profile alone",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"wz-seat-"));
  const own=path.join(root,"home",".local","share","warzone2100"),folder=path.join(root,"seat");
  fs.mkdirSync(own,{recursive:true});
  fs.writeFileSync(path.join(own,"config"),"[General]\nplayerName = Old\nwidth=1920\n");
  const launch=name=>seatLaunch({join,ticket,name,folder,home:path.join(root,"home"),platform:"linux"});
  assert.deepEqual(launch("Zoë/../x"),["--configdir="+folder,"--join=100.64.0.3:2100"]);
  assert.equal(fs.readFileSync(path.join(folder,"config"),"utf8"),"[General]\nplayerName=Zox\nwidth=1920\n");
  assert.equal(fs.readFileSync(path.join(own,"config"),"utf8"),"[General]\nplayerName = Old\nwidth=1920\n");
  assert.ok(fs.readFileSync(path.join(folder,"multiplay","players","Zox.sta2"),"utf8").includes(seatKey(ticket).secret));
  // Choices made during a campaign stay until the player changes their own.
  fs.writeFileSync(path.join(folder,"config"),"[General]\nplayerName=Zox\nwidth=1280\n");
  launch("Zox");
  assert.match(fs.readFileSync(path.join(folder,"config"),"utf8"),/width=1280/);
  const later=new Date(Date.now()+60000);
  fs.utimesSync(path.join(own,"config"),later,later);
  launch("");
  assert.equal(fs.readFileSync(path.join(folder,"config"),"utf8"),"[General]\nplayerName=Player\nwidth=1920\n");
  assert.throws(()=>seatLaunch({join:{host:"x y",port:1},ticket,folder,home:root,platform:"linux"}));
});
