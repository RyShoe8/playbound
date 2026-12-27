import test from "node:test";
import assert from "node:assert/strict";
import dgram from "node:dgram";
import {joinName,kartSeat,openRace,packetMessages,raceObserver} from "./campaignRace.js";

const [A,B]=["a","b"].map(c=>kartSeat(c.repeat(32)));
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16BE(n);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const text=s=>Buffer.concat([Buffer.from([Buffer.byteLength(s)]),Buffer.from(s)]);
const bytes=(...n)=>Buffer.from(n);

/** One ENet packet holding one reliable message. */
const packet=(...messages)=>Buffer.concat([u16(0x8000),u16(1),
  ...messages.flatMap(m=>[bytes(0x86,0),u16(1),u16(m.length),m])]);
const join=(name,{agent="SuperTuxKart/1.5 (Windows)",players=1,account=0}={})=>Buffer.concat([bytes(0x82,1),u32(6),text(agent),
  u16(1),text("cap"),u16(1),u16(1),text("tux"),text("lighthouse"),bytes(players),u32(account),u32(0),bytes(0),bytes(1),text(name)]);
const start=(track,names)=>Buffer.concat([bytes(0x82,10),u32(1),bytes(0),text(track),bytes(0,4,0),bytes(names.length),
  ...names.flatMap(n=>[text(n),Buffer.alloc(15),text("tux"),text("")])]);
const finish=(kart,seconds)=>{const b=Buffer.alloc(7);b.set([0x83,1,kart]);b.writeFloatBE(seconds,3);return b;};
const watch=()=>{const saved=[];const read=raceObserver("lighthouse",[A,B],(winner,times)=>saved.push([winner,times.map(Math.round)]));
  return {saved,read:(...list)=>list.forEach(m=>read(m))};};

test("the name in a join request is read only from an ordinary player",()=>{
  assert.equal(joinName(join(A)),A);
  assert.equal(joinName(join(A,{agent:"AI"})),"");
  assert.equal(joinName(join(A,{players:2})),"");
  assert.equal(joinName(join(A,{account:7})),"");
  assert.equal(joinName(join(A).subarray(0,20)),"");
  assert.equal(joinName(finish(0,90)),undefined);
});
test("packets are unpacked and broken ones refused",()=>{
  const both=packetMessages(packet(finish(0,90),finish(1,95)));
  assert.equal(both.messages.length,2);
  assert.equal(both.split,false);
  assert.equal(packetMessages(packet(finish(0,90)).subarray(0,12)),null);
  assert.equal(packetMessages(Buffer.concat([u16(0x4000),finish(0,90)])),null);
  assert.equal(packetMessages(bytes(1)),null);
});
test("the first seat across the line wins, whichever kart they drove",()=>{
  const race=watch();
  race.read(start("lighthouse",[B,A]),finish(0,171.4),finish(1,180));
  assert.deepEqual(race.saved,[[1,[180,171]]]);
  race.read(finish(0,20));
  assert.equal(race.saved.length,1);
});
test("other tracks, strangers, ties, repeats and impossible times decide nothing",()=>{
  for(const list of [
    [finish(0,90),finish(1,95)],
    [start("cocoa_temple",[A,B]),finish(0,90),finish(1,95)],
    [start("lighthouse",[A,"Someone"]),finish(0,90),finish(1,95)],
    [start("lighthouse",[A,A]),finish(0,90),finish(1,95)],
    [start("lighthouse",[A,B,"Third"]),finish(0,90),finish(1,95)],
    [start("lighthouse",[A,B]),finish(0,90)],
    [start("lighthouse",[A,B]),finish(0,90),finish(0,95)],
    [start("lighthouse",[A,B]),finish(0,90),finish(1,90)],
    [start("lighthouse",[A,B]),finish(0,2),finish(1,NaN)],
    [start("lighthouse",[A,B]),finish(0,90),start("lighthouse",[B,A]),finish(0,95)],
  ]){
    const race=watch();
    race.read(...list);
    assert.deepEqual(race.saved,[]);
  }
  // The same announcement twice is still one race.
  const race=watch();
  race.read(start("lighthouse",[A,B]),finish(0,90),start("lighthouse",[A,B]),finish(1,95));
  assert.equal(race.saved.length,1);
});

test("the relay lets the two seats in, turns strangers away and hears the result",async t=>{
  const socket=async()=>{const s=dgram.createSocket("udp4");await new Promise(r=>s.bind(0,"127.0.0.1",r));return s;};
  const server=await socket(),spare=await socket(),port=spare.address().port;
  await new Promise(r=>spare.close(r));
  const heard=[],back=new Map(),saved=[];
  server.on("message",(buf,from)=>{const name=joinName(packetMessages(buf).messages[0]);heard.push(name);back.set(name,from.port);});
  let up=false;
  const close=openRace({port,inner:server.address().port,names:[A,B],track:"lighthouse",ready:()=>up,save:(...r)=>saved.push(r)});
  const players=await Promise.all([socket(),socket(),socket()]);
  t.after(()=>{close();for(const s of [server,...players])s.close();});
  up=true;
  await new Promise(r=>setTimeout(r,400));
  const say=(i,m)=>players[i].send(packet(m),port,"127.0.0.1");
  say(0,join(A));say(1,join("Someone"));say(2,join(B));
  await new Promise(r=>setTimeout(r,150));
  assert.deepEqual(heard.sort(),[A,B].sort());
  // Someone else with a copied name can't take a seat that's in use.
  say(1,join(A));
  await new Promise(r=>setTimeout(r,100));
  assert.equal(heard.length,2);
  const got=new Promise(r=>players[0].once("message",r));
  for(const m of [start("lighthouse",[A,B]),finish(1,88),finish(0,91)])server.send(packet(m),back.get(A),"127.0.0.1");
  assert.deepEqual(await got,packet(start("lighthouse",[A,B])));
  await new Promise(r=>setTimeout(r,100));
  assert.equal(saved.length,1);
  assert.equal(saved[0][0],1);
});
