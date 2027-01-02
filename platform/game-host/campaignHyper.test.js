import test from "node:test";
import assert from "node:assert/strict";
import {hyperConfig,hyperObserver,hyperSeat} from "./campaignHyper.js";

const seats=["a".repeat(32),"b".repeat(32)],[A,B]=seats.map(code=>"key_"+hyperSeat(code));
// Lines as the 4.5.0 server prints them.
const event=(kind,data)=>`[13:56:53] [T28601] SERVER_EVENT match_${kind}: ${JSON.stringify(data)}\n`;
const team=(account,score)=>({...(score===undefined?{}:{score}),players:account?[{...(score===undefined?{}:{score:9}),nickname:"Ace",account}]:[]});
const start=event("start",{team_1:team(A),team_2:team(B)});
const end=(...sides)=>event("end",{team_1:team(...sides[0]),team_2:team(...sides[1])});
function room(){
  const saved=[],clock={now:0};
  return {saved,clock,read:hyperObserver(seats,(...result)=>saved.push(result),()=>clock.now)};
}

test("the closing report names the winner by seat",()=>{
  const {saved,clock,read}=room();
  // Output arrives in pieces.
  read(start.slice(0,40));read(start.slice(40));
  clock.now=600500;
  read(end([B,7],[A,4]));
  read(end([A,7],[B,4]));
  assert.deepEqual(saved,[[1,601,[{score:4,kills:0,deaths:0},{score:7,kills:0,deaths:0}]]]);
});
test("nothing else settles a match",()=>{
  const {saved,read}=room();
  read(end([A,7],[B,4])); // no start
  read(start);
  read(end([A,7],["key_"+"0".repeat(64),4])); // a stranger
  read(end([A,7],[null,4])); // an empty side
  read(end([A,2],[B,4])); // the leader walked out
  read(end([A,3],[B,3]));
  read("[13:56:53] [T28601] Ace: "+end([A,7],[B,4]).slice(20)); // chat
  read("[13:56:53] [T28601] SERVER_EVENT match_end: {\n");
  assert.deepEqual(saved,[]);
});
test("the room stays off the public list and the public ladder",()=>{
  const config=JSON.parse(hyperConfig(["--server-port","8415"]));
  assert.equal(config.server_start.port,8415);
  assert.equal(config.server.notified_server_list,"");
  assert.equal(config.server_private.report_ranked_match_url,"");
});
