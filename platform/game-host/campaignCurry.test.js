import {test} from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import {curryShift,frames,fromPlayer,openCurry,playerFrame} from "./campaignCurry.js";

const score=(more={})=>({type:"menu",menu:"score",data:{points:260,stars:1,players:2,demands_completed:9,demands_failed:2,...more}});
function kitchen(){
  const saved=[],sent=[],waits=[];
  let clock=1000;
  const shift=curryShift({map:"paris",send:(seat,packet)=>sent.push([seat,packet]),save:(...result)=>saved.push(result),
    now:()=>clock,later:run=>waits.push(run)});
  const both=packet=>{shift.server(0,packet);shift.server(1,packet);};
  return {shift,saved,sent,both,
    wait:()=>waits.splice(0).forEach(run=>run()),
    at:ms=>{clock=ms;},
    enter(seat,id){shift.server(seat,{type:"game_data",is_lobby:true});shift.server(seat,{type:"joined",id});},
    start(){both({type:"game_data",is_lobby:false,metadata:{name:"paris"}});both({type:"menu",menu:"announce_start"});}};
}

test("the kitchen opens once both cooks are in the lobby",()=>{
  const k=kitchen();
  k.enter(0,7);k.wait();
  assert.equal(k.sent.length,0);
  k.enter(1,8);k.wait();
  assert.deepEqual(k.sent,[[0,{type:"initiate_vote",player:7,subject:{action:"start_game",config:{map:"paris",hand_count:null,timer:null,bots:[]}}}]]);
  k.shift.gone(1);k.wait();
  assert.equal(k.sent.length,1);
});
test("a shift with a star is saved once with what each cook did",()=>{
  const k=kitchen();
  k.enter(0,7);k.enter(1,8);k.start();
  k.shift.player(0,{type:"interact",target:{tile:[1,2]}});
  k.shift.player(0,{type:"interact",target:null});
  for(const boost of [true,true,false,true])k.shift.player(1,{type:"movement",boost});
  k.at(421_000);
  k.shift.server(0,score());
  assert.equal(k.saved.length,0);
  // The server sends this cook back to the lobby before the other one is told.
  k.shift.server(0,{type:"game_data",is_lobby:true});
  k.shift.server(1,score());
  assert.deepEqual(k.saved,[[420,[[9,1,0],[9,0,2]]]]);
  k.both(score());
  assert.equal(k.saved.length,1);
});
test("no star, a missing cook or another kitchen saves nothing and the shift can be tried again",()=>{
  const k=kitchen();
  k.enter(0,7);k.enter(1,8);k.start();
  k.both(score({stars:0}));
  k.start();k.both(score({players:1}));
  k.start();k.shift.server(0,score());k.shift.gone(1);k.shift.server(0,score());
  k.both({type:"game_data",is_lobby:false,metadata:{name:"salad"}});k.both(score());
  assert.equal(k.saved.length,0);
  k.both({type:"game_data",is_lobby:true});
  k.enter(1,9);k.wait();
  assert.equal(k.sent.length,1);
  k.start();k.both(score());
  assert.equal(k.saved.length,1);
});
test("players can cook and talk but not run the kitchen",()=>{
  const pass=packet=>fromPlayer(JSON.stringify(packet),"Chef 1");
  for(const packet of [{type:"movement",player:1},{type:"ready"},{type:"communicate",message:{text:"Two tomatoes!"}},{type:"communicate",message:{text:"/start-tutorial sandwich"}}])
    assert.equal(pass(packet),JSON.stringify(packet));
  for(const packet of [{type:"initiate_vote"},{type:"cast_vote"},{type:"replay_tick"},{type:"communicate",message:{text:"/end"}},{type:"communicate",message:{text:"  /start junior"}},null])
    assert.equal(pass(packet),null);
  assert.equal(JSON.parse(pass({type:"join",name:" "})).name,"Chef 1");
  assert.equal(JSON.parse(pass({type:"join",name:"Mo"})).name,"Mo");
});
test("messages survive being cut anywhere",()=>{
  const long=JSON.stringify({type:"communicate",message:{text:"é".repeat(200)}});
  const stream=Buffer.concat([playerFrame('{"type":"ready"}'),playerFrame(long)]);
  for(const step of [1,7,stream.length]){
    const got=[],read=frames((raw,text)=>got.push(text),60_000);
    for(let at=0;at<stream.length;at+=step)read(stream.subarray(at,at+step));
    assert.deepEqual(got,['{"type":"ready"}',long]);
  }
  assert.throws(()=>frames(()=>{},100)(playerFrame(long)));
  // A message sent in pieces could hide a command.
  assert.throws(()=>frames(()=>{},100)(Buffer.from([0x01,0x80,0,0,0,0])));
});
test("only the two seat codes get through the door",async t=>{
  const heard=[];
  const inner=net.createServer(socket=>{
    socket.on("error",()=>{});
    socket.once("data",head=>{
      heard.push(head.toString("latin1"));
      socket.write("HTTP/1.1 101 Switching Protocols\r\n\r\n");
      socket.on("data",frames((raw,text)=>heard.push(text),60_000));
    });
  });
  await new Promise(done=>inner.listen(0,"127.0.0.1",done));
  const spare=net.createServer();
  await new Promise(done=>spare.listen(0,done));
  const port=spare.address().port;
  await new Promise(done=>spare.close(done));
  const seats=["a1".repeat(6),"b2".repeat(6)];
  const close=openCurry({port,inner:inner.address().port,map:"paris",seats,save(){}});
  t.after(()=>{close();inner.close();});
  const knock=code=>new Promise(done=>{
    const socket=net.connect(port,"127.0.0.1",()=>socket.write("GET /"+code+" HTTP/1.1\r\nHost: x\r\nSec-WebSocket-Extensions: permessage-deflate\r\n\r\n"));
    socket.once("data",data=>done([data.toString("latin1").split("\r\n")[0],socket]));
  });
  assert.match((await knock("c3".repeat(6)))[0],/403/);
  assert.match((await knock(""))[0],/403/);
  assert.equal(heard.length,0);
  const [line,socket]=await knock(seats[1]);
  assert.match(line,/101/);
  assert.match(heard[0],/^GET \/ HTTP\/1\.1\r\nHost: x\r\n/);
  assert.doesNotMatch(heard[0],/extensions|b2b2/i);
  socket.write(playerFrame('{"type":"initiate_vote"}'));
  socket.write(playerFrame('{"type":"join","name":""}'));
  while(heard.length<2)await new Promise(done=>setTimeout(done,10));
  assert.equal(JSON.parse(heard[1]).name,"Chef 2");
  socket.destroy();
});
