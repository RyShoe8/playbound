import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import {once} from "node:events";
import {hogHost,hogRecording,hogSeat,hogWinner,moves,openDoor} from "./campaignHogs.js";

const seats=["a".repeat(32),"b".repeat(32)],[A,B]=seats.map(hogSeat);
const em=(...texts)=>Buffer.concat(texts.map(text=>Buffer.concat([Buffer.from([text.length]),Buffer.from(text)]))).toString("base64");
const hogs=Array.from({length:8},(_,i)=>["Hog "+i,"NoHat"]).flat();
const team=(name,owner,level="0")=>["ADD_TEAM",name,"Statue","Plane","Default","hedgewars",owner,level,...hogs];
function room(verdict=0){
  const sent=[],saved=[],judged=[],clock={now:0};
  const hear=hogHost({seats,map:"Cake",send:(...line)=>sent.push(line),now:()=>clock.now,seedFor:n=>"{seed-"+n+"}",
    judge:async(...given)=>{judged.push(given);return verdict;},save:(...r)=>saved.push(r)});
  hear(["CONNECTED","Hedgewars server","3"]);hear(["LOBBY:JOINED","PlayBound"]);
  return {sent,saved,judged,clock,hear,kinds:()=>sent.map(line=>line[0])};
}
function playing(verdict){
  const r=room(verdict);
  r.hear(["JOINED","PlayBound"]);r.hear(["JOINED",A]);r.hear(["JOINED",B]);
  r.hear(team("Reds",B));r.hear(team("Blues",A));
  r.hear(["CLIENT_FLAGS","+r",A]);r.hear(["CLIENT_FLAGS","+r",B]);
  return r;
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test("the host opens one room with a fixed map, scheme and weapons",()=>{
  const {sent}=room();
  assert.deepEqual(sent.slice(0,3),[["NICK","PlayBound"],["PROTO","59"],["CREATE_ROOM","PlayBound campaign"]]);
  const config=Object.fromEntries(sent.filter(l=>l[0]==="CFG").map(l=>[l[1],l.slice(2)]));
  assert.equal(config.MAP[0],"Cake");
  assert.equal(config.SCHEME.length,44);
  assert.equal(config.AMMO[1].length,236);
});
test("a stranger, a second team and a computer team are shown out",()=>{
  const r=room();
  r.hear(["JOINED","Ace"]);r.hear(["JOINED",A]);
  r.hear(team("One",A));r.hear(team("Two",A));
  r.hear(team("Robots",B,"3"));
  assert.deepEqual(r.sent.filter(l=>l[0]==="KICK"),[["KICK","Ace"],["KICK",A],["KICK",B]]);
});
test("the match starts once both have a team and are ready",()=>{
  const r=playing();
  assert.deepEqual(r.sent.slice(-5),[["TEAM_COLOR","Reds","0"],["HH_NUM","Reds","4"],["TEAM_COLOR","Blues","5"],["HH_NUM","Blues","4"],["START_GAME"]]);
});
test("the moves are played back for the winner",async()=>{
  const r=playing(1);
  r.hear(["RUN_GAME"]);
  r.hear(["EM",em("+ab","Lcd")]);
  r.clock.now=300400;
  r.hear(["CLIENT_FLAGS","-g",A]);r.hear(["EM",em("FBlues")]);r.hear(["CLIENT_FLAGS","-g",B]);
  await settle();
  const [recording,names]=r.judged[0];
  assert.deepEqual(names,["Blues","Reds"]);
  assert.ok(recording.includes("\x03Lcd\x03#"));
  assert.ok(!recording.includes("+ab")&&!recording.includes("FBlues"));
  assert.ok(recording.indexOf("Reds")<recording.indexOf("Blues"));
  assert.deepEqual(r.saved,[[1,301]]);
});
test("a draw or a lost player sets up another go",async()=>{
  const draw=playing(null);
  draw.hear(["RUN_GAME"]);draw.hear(["CLIENT_FLAGS","-g",A,B]);
  await settle();
  assert.deepEqual(draw.saved,[]);
  assert.deepEqual(draw.sent.filter(l=>l[1]==="SEED").map(l=>l[2]),["{seed-1}","{seed-2}"]);
  const gone=playing(0);
  gone.hear(["RUN_GAME"]);gone.hear(["LEFT",A,"bye"]);gone.hear(["CLIENT_FLAGS","-g",B]);
  await settle();
  assert.deepEqual([gone.judged,gone.saved],[[],[]]);
});
test("broken moves are refused and each hog's health is in the recording",()=>{
  assert.equal(moves(Buffer.from([9,65]).toString("base64")),null);
  const text=hogRecording("Cake","{x}",[{name:"Reds",fort:"Plane",color:"0",hogs:[["Ann","NoHat"]]}],[]).toString("latin1");
  assert.match(text,/eaddteam <hash> 2113696 Reds/);
  assert.match(text,/eaddhh 0 100 Ann/);
});
test("the recording leaves chat out, keeps the clock running and uses each map's own look",()=>{
  assert.equal(moves(em("shello","LXX","+XX")).length,1);
  const end=hogRecording("Hammock","{x}",[],[]);
  assert.deepEqual([...end.subarray(-10)],[3,35,255,255,3,43,255,255,1,33]);
  assert.match(end.toString("latin1"),/etheme Nature/);
});
test("only a single named winner counts",()=>{
  assert.equal(hogWinner("WINNERS\n1\nBlues\nWINNERS\n1\nReds\n",["Blues","Reds"]),1);
  assert.equal(hogWinner("x\nWINNERS\n1\nReds\nGHOST_POINTS\n0\n",["Blues","Reds"]),1);
  for(const text of ["DRAW\n","WINNERS\n2\nReds\nBlues\n","WINNERS\n1\nOther\n",""])assert.equal(hogWinner(text,["Blues","Reds"]),null);
});
test("the door lets a seat in, walks them to the room and turns others away",async()=>{
  const heard=[];
  const server=net.createServer(s=>{s.setEncoding("utf8");s.on("error",()=>{});s.write("CONNECTED\nHedgewars\n3\n\n");s.on("data",d=>{heard.push(d);if(d.includes("NICK"))s.write("LOBBY:JOINED\n"+A+"\n\n");});});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const spare=net.createServer();spare.listen(0);await once(spare,"listening");
  const port=spare.address().port;spare.close();await once(spare,"close");
  const close=openDoor({port,inner:server.address().port,names:[A,B]});
  const visit=async name=>{
    const s=net.connect(port,"127.0.0.1");s.setEncoding("utf8");s.on("error",()=>{});
    let got="";s.on("data",d=>{got+=d;});
    await once(s,"connect");s.write("NICK\n"+name+"\n\nPROTO\n59\n\n");
    await new Promise(resolve=>setTimeout(resolve,150));
    return {s,got:()=>got};
  };
  try{
    const inside=await visit(A);
    assert.match(inside.got(),/LOBBY:JOINED/);
    assert.match(heard.join(""),/JOIN_ROOM\nPlayBound campaign/);
    const stranger=await visit("Ace");
    assert.ok(stranger.s.destroyed||stranger.s.readableEnded);
    assert.ok(!heard.join("").includes("Ace"));
    inside.s.destroy();
  }finally{close();server.closeAllConnections?.();server.close();}
});
