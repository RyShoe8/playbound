import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import {once} from "node:events";
import {hello,openTtd,packet,ttdConfig,ttdDate,ttdPassword,ttdReferee,ttdSeat} from "./campaignTtd.js";

const seats=["a".repeat(32),"b".repeat(32)],[A,B]=seats.map(ttdSeat),NEW=254;
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const i64=n=>{const b=Buffer.alloc(8);b.writeBigInt64LE(BigInt(n));return b;};
const z=s=>Buffer.from(s+"\0");
const join=(client,name,company=NEW)=>[109,Buffer.concat([u32(client),z("127.0.0.1"),z(name),Buffer.from([0]),u32(0),Buffer.from([company])])];
const move=(client,name,company)=>[110,Buffer.concat([u32(client),z(name),Buffer.from([company])])];
const left=client=>[112,Buffer.concat([u32(client),Buffer.from([3])])];
const gone=(company,why)=>[116,Buffer.from([company,why])];
const day=n=>[107,u32(n)];
const books=(company,value)=>[117,Buffer.concat([Buffer.from([company]),i64(1),i64(2),i64(3),Buffer.alloc(2),i64(value),Buffer.alloc(4),i64(0),Buffer.alloc(4)])];
const end=ttdDate(1952);
function room(){
  const orders=[],saved=[],clock={now:0};let asked=0;
  const hear=ttdReferee(seats,1950,{order:text=>orders.push(text),ask:()=>asked++,save:(...r)=>saved.push(r)},()=>clock.now);
  return {orders,saved,clock,asked:()=>asked,read:(...list)=>list.forEach(e=>hear(...e))};
}
const both=[join(2,A),move(2,A,0),join(3,B),move(3,B,1)];

test("the game's own day numbers are used",()=>assert.equal(ttdDate(1950),0x0ade1f));
test("a stranger is shown out and the company they started is closed",()=>{
  const {orders,read}=room();
  read(join(1,"PlayBound",255),join(2,"Ace"),move(2,"Ace",0),left(2));
  assert.deepEqual(orders,['kick 2 "This room is reserved"','kick 2 "This room is reserved"',"reset_company 1"]);
});
test("the richer company wins once the books close",()=>{
  const {saved,clock,asked,read}=room();
  read(...both,day(end));
  assert.equal(asked(),0);
  clock.now=1620500;
  read(day(end+1),books(0,214400),books(1,214300));
  assert.equal(asked(),1);
  assert.deepEqual(saved,[[0,1621,[{score:214,kills:0,deaths:0},{score:214,kills:0,deaths:0}]]]);
});
test("a level result runs on",()=>{
  const {saved,asked,read}=room();
  read(...both,day(end+1),books(0,1),books(1,1),day(end+2),books(0,1));
  assert.deepEqual(saved,[]);
  read(books(1,90000));
  assert.equal(asked(),2);
  assert.equal(saved[0][0],1);
});
test("somebody who drops out gets their own company back",()=>{
  const {orders,saved,read}=room();
  read(...both,left(2),join(5,A),move(5,A,2),move(5,A,0));
  assert.deepEqual(orders,["move 5 1","reset_company 3"]);
  // A second person with the same name is a stranger, and a new name changes nothing.
  read(join(6,A),move(3,"Ace",1),move(3,"Ace",0));
  assert.deepEqual(orders.slice(2),['kick 6 "This room is reserved"',"move 3 2"]);
  read(day(end+1),books(0,5000),books(1,9000));
  assert.equal(saved[0][0],1);
});
test("going bankrupt loses, and a company closed any other way decides nothing",()=>{
  for(const [why,winner] of [[2,1],[0,undefined]]){
    const {saved,read}=room();
    read(...both,gone(0,why));
    assert.equal(saved[0]?.[0],winner);
  }
});
test("nothing counts before both players have a company",()=>{
  const {saved,asked,read}=room();
  read(...both.slice(0,2),day(end+1),books(0,9000),gone(0,2));
  assert.equal(asked(),0);
  assert.deepEqual(saved,[]);
});
test("the room stays off the public list and waits for both players",()=>{
  const lines=ttdConfig("arctic",32000,ttdPassword(seats)).split("\n");
  for(const line of ["server_game_type = local","server_admin_port = 32000","min_active_clients = 2","landscape = arctic","starting_year = 1960"])
    assert.ok(lines.includes(line),line);
  assert.ok(!seats.some(seat=>lines.join().includes(seat)));
});
test("the room signs in and reads reports that arrive in pieces",async t=>{
  const server=net.createServer();
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const saved=[],close=openTtd({port:server.address().port,map:"temperate",seats,save:(...r)=>saved.push(r)});
  t.after(()=>{close();server.close();});
  const [socket]=await once(server,"connection");
  assert.deepEqual((await once(socket,"data"))[0],hello(ttdPassword(seats)));
  // Shorter reports than expected are skipped.
  const bytes=Buffer.concat([packet(107,Buffer.from([1])),...[...both,day(end+1),books(0,70000),books(1,80000)].map(([type,body])=>packet(type,body))]);
  for(let i=0;i<bytes.length;i+=7)socket.write(bytes.subarray(i,i+7));
  while(!saved.length)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(saved[0][0],1);
  socket.destroy();
});
