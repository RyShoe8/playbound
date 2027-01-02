import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import {once} from "node:events";
import {openTee,teeConfig,teePassword,teeReferee,teeSeat} from "./campaignTee.js";

const seats=["a".repeat(32),"b".repeat(32)],[A,B]=seats.map(teeSeat);
const game=text=>"[2027-01-02 12:02:58][game]: "+text;
const join=(slot,name)=>game(`team_join player='${slot}:${name}' team=0`);
const start=game("start match type='DM' teamplay='0'");
const kill=(by,fell,weapon=1)=>game(`kill killer='${by}:0:${by?B:A}' victim='${fell}:0:${fell?B:A}' weapon=${weapon} special=0`);
function room(){
  const orders=[],saved=[],clock={now:0};
  const line=teeReferee(seats,text=>orders.push(text),(...result)=>saved.push(result),()=>clock.now);
  return {orders,saved,clock,read:(...lines)=>lines.forEach(l=>line(l))};
}

test("a stranger is shown out and both seats start over together",()=>{
  const {orders,read}=room();
  read(start,join(0,A),join(1,"Ace"),join(2,A));
  assert.deepEqual(orders,["kick 1 This room is reserved","kick 2 This room is reserved"]);
  read(join(1,B));
  assert.equal(orders.at(-1),"restart 10");
});
test("first to fifteen wins, and an accident costs a point",()=>{
  const {saved,clock,read}=room();
  // Practice before the start never counts.
  read(start,join(0,A),join(1,B),kill(1,0),start,kill(1,1,-1),kill(0,0,-3),...Array(14).fill(kill(0,1)));
  assert.deepEqual(saved,[]);
  clock.now=90500;
  read(kill(0,1),kill(0,1));
  assert.deepEqual(saved,[[0,91,[{score:15,kills:15,deaths:0},{score:-1,kills:0,deaths:16}]]]);
});
test("when time runs out the next match closes this one",()=>{
  const {saved,clock,read}=room();
  read(join(0,A),join(1,B),start,kill(1,0));
  clock.now=610000;
  read(start);
  assert.deepEqual(saved,[[1,610,[{score:0,kills:0,deaths:1},{score:1,kills:1,deaths:0}]]]);
});
test("leaving empties the score, and chat can't pretend to be the game",()=>{
  const {saved,orders,read}=room();
  read(join(0,A),join(1,B),start,kill(0,1),game(`leave player='1:${B}'`),start,join(3,B),start);
  assert.deepEqual(orders,["restart 10","restart 10"]);
  read(...Array(20).fill("[2027-01-02 12:02:58][chat]: 0:0:"+A+": "+kill(0,3)),start);
  assert.deepEqual(saved,[]);
});
test("the room is private and its console only listens on this machine",()=>{
  const text=teeConfig("dm9",32000,teePassword(seats));
  for(const line of ["sv_register 0","sv_map dm9","sv_gametype dm","ec_bindaddr localhost","ec_port 32000","sv_player_slots 2"])
    assert.ok(text.split("\n").includes(line),line);
  assert.ok(!seats.some(seat=>text.includes(seat)));
  // The game cuts longer names and passwords.
  assert.ok(A.length<=15&&teePassword(seats).length<=31);
});
test("the room signs in to the console and reads lines that arrive in pieces",async t=>{
  const server=net.createServer();
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const saved=[],close=openTee({port:server.address().port,seats,save:(...r)=>saved.push(r)});
  t.after(()=>{close();server.close();});
  const [socket]=await once(server,"connection");
  assert.equal(String((await once(socket,"data"))[0]),teePassword(seats)+"\n");
  const text=[join(0,A),join(1,B),start,...Array(15).fill(kill(0,1)),""].join("\n\0");
  for(let i=0;i<text.length;i+=40)socket.write(text.slice(i,i+40));
  while(!saved.length)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(saved[0][0],0);
  socket.destroy();
});
