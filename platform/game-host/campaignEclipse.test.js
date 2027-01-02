import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import {PassThrough} from "node:stream";
import {once} from "node:events";
import {ECDH,createECDH} from "node:crypto";
import {eclipseConfig,eclipseReferee,eclipseSeat,openEclipse} from "./campaignEclipse.js";

const seats=["a".repeat(32),"b".repeat(32)],[A,B]=seats.map(eclipseSeat);

/** What the game's own client sends back: the secret it shares with the question. */
function solve(question,key){
  const point=ECDH.convertKey((question[0]==="-"?"03":"02")+question.slice(1).padStart(48,"0"),"prime192v1","hex","hex","uncompressed");
  const mine=createECDH("prime192v1");
  mine.setPrivateKey(key.padStart(48,"0"),"hex");
  return mine.computeSecret(point,"hex","hex").replace(/^0+/,"");
}
function room(map="trespass"){
  const sent=[],saved=[];
  return {sent,saved,...eclipseReferee(map,[A,B],text=>sent.push(text),(...result)=>saved.push(result))};
}
const report=({map="trespass",rules="2 16385",rows=[[A,15,14,6],[B,-1,6,15]],end=true}={})=>["stats begin",`stats game "${map}" ${rules} 412 2 1`,
  'stats server "PlayBound campaign" 2.0.0 28801','stats team 0 0 "Neutral"',
  ...rows.flatMap(([seat,score,frags,deaths],i)=>[`stats player "Ace" "${seat.name}" ${score} 300 ${frags} ${deaths} ${i} 412`,
    `stats weapon ${i} "${seat.name}" pistol 0 17 0 0 0 0 0 0 0 0 0 0 0 0`]),...(end?["stats end"]:[])];

test("only a seat's own key gets into the room",()=>{
  const {account,sent}=room();
  account("server 28801 * 200 \"PlayBound campaign\" 1 \"master\"");
  account("reqserverauth playbound");
  assert.deepEqual(sent.splice(0),["succserverauth playbound s"]);
  account("reqauth 1 pb-0000000000000000 1.2.3.4");
  assert.deepEqual(sent.splice(0),["failauth 1"]);
  for(const [id,seat,key] of [["2",A,A.key],["3",B,B.key],["4",A,B.key]]){
    account(`reqauth ${id} ${seat.name} 1.2.3.4`);
    const [,asked,question]=/^chalauth (\d+) ([+-][0-9a-f]+)$/.exec(sent.pop());
    assert.equal(asked,id);
    account(`confauth ${id} ${solve(question,key).toUpperCase()}`);
    assert.deepEqual(sent.splice(0),key===seat.key?[`succauth ${id} ${seat.name} s`,"sync sv_gamepaused 1"]:["failauth "+id]);
    // An answer counts once.
    account(`confauth ${id} ${solve(question,key)}`);
    assert.deepEqual(sent.splice(0),["failauth "+id]);
  }
  account("confauth 9");
  assert.deepEqual(sent,["failauth 9"]);
});
test("the clock runs only while both players are in",()=>{
  const {output,sent}=room();
  const joined=n=>`Ace (1) has joined the game (global supporter: ${A.name}) [2.0.0-win64-master] (${n} player${n===1?"":"s"})`;
  output(joined(1));
  output(joined(2));
  output("Skye has left the game (disconnected by server, 1 player)");
  output("Skye has left the game (normal, 0 players)");
  output("Match start, fight!");
  assert.deepEqual(sent,[1,0,1,1].map(n=>"sync sv_gamepaused "+n));
});
test("the server's closing report names the winner",()=>{
  const {account,saved}=room();
  for(const line of [...report(),...report({rows:[[A,0,0,0],[B,15,15,0]]})])account(line);
  assert.deepEqual(saved,[[0,412,[{score:15,kills:14,deaths:6},{score:-1,kills:6,deaths:15}]]]);
  const odd=room();
  for(const line of report({rows:[[B,9,9,1],[A,2,2,9]]}))odd.account(line.replace('"Ace"','"A^"ce^^ 1"'));
  assert.equal(odd.saved[0][0],1);
});
test("ties, missing seats, strangers and other matches stay undecided",()=>{
  const {account,saved}=room();
  for(const change of [{rows:[[A,7,7,7],[B,7,7,7]]},{rows:[[A,15,15,0]]},{rows:[[A,15,15,0],[A,2,2,2]]},{map:"ennui"},{rules:"2 0"},{rules:"1 16385"},
    {rows:[[A,15,15,0],[B,2,2,2],[{name:""},0,0,0]]},{end:false}])
    for(const line of report(change))account(line);
  assert.equal(saved.length,0);
  // A new report starts clean.
  for(const line of report())account(line);
  assert.equal(saved.length,1);
});
test("the account server answers one game server at a time on this machine only",async t=>{
  const output=new PassThrough(),saved=[];
  const free=net.createServer().listen(0,"127.0.0.1");
  await once(free,"listening");
  const {port}=free.address();
  free.close();
  await once(free,"close");
  const close=openEclipse({port,map:"trespass",seats,output,save:(...result)=>saved.push(result)});
  t.after(close);
  const game=net.connect(port,"127.0.0.1");
  game.write("reqserver");
  await once(game,"connect");
  game.write("auth playbound\n");
  assert.equal(String((await once(game,"data"))[0]),"succserverauth playbound s\n");
  const other=net.connect(port,"127.0.0.1").on("error",()=>{});
  await once(other,"close");
  output.write("Skye has joined the game (player) [2.0.0-win64-master] (2 players)\n");
  assert.equal(String((await once(game,"data"))[0]),"sync sv_gamepaused 0\n");
  game.write(report().join("\n")+"\nreqserverauth done\n");
  await once(game,"data");
  assert.equal(saved.length,1);
  // A restarted server can take the same address.
  const gone=once(game,"close");
  close();
  await gone;
});
test("the room's settings keep a slow player in the match",()=>{
  const text=eclipseConfig("auster",31234);
  for(const line of ['servermaster "127.0.0.1"',"servermasterport 31234","sv_connectlock 2","sv_serverclients 2","sv_botlimit 0","sv_gamepaused 1",
    "sv_defaultmap auster","sv_defaultmode 2","sv_defaultmuts 16385","sv_waitforplayerinfo 300000","httpserver 0"])assert.ok(text.split("\n").includes(line),line);
});
