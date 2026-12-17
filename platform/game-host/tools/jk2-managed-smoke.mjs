import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs";
import {setTimeout as wait} from "node:timers/promises";
import {once} from "node:events";
import path from "node:path";
import {fileURLToPath} from "node:url";

const gameSlug="star-wars-jedi-knight-ii";
if(process.platform!=="linux" || process.getuid()===0 || process.env.PB_PRIVATE_JK2_TEST!=="1")throw Error("Run in an isolated private network as a non-root account");
const root=fs.mkdtempSync("/tmp/pb-jk2-managed-");
const directory=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const previousHomes=new Set(fs.readdirSync("/tmp"));
const secret=randomBytes(32).toString("hex");
const env={PATH:"/usr/local/bin:/usr/bin:/bin:/usr/games", LANG:"C.UTF-8",HOME:root,
  GAME_HOST_BIND_ADDRESS:"127.0.0.1", GAME_HOST_PUBLIC_IP:"127.0.0.1", GAME_HOST_PORT:"38471", GAME_HOST_SECRET:secret,
  GAME_HOST_GAMES_DIR:"/opt/playbound-host/games", GAME_HOST_STATE_DIR:root+"/state",
  GAME_HOST_MANAGED_LOG_DIR:root+"/logs",MIRROR_ARCHIVE_DIR:root+"/archives",PLAYBOUND_SITE_URL:"http://127.0.0.1:38471"};
let agent,output="";
const rooms=["official","jk2mv"].map((editionSlug,i)=>({editionSlug,gameSlug,communityServerId:randomBytes(12).toString("hex"),
  name:"PB private "+i,settings:{map:i?"duel_bay":"ffa_raven",maxPlayers:i?6:12}}));
async function api(route,method="GET",body){
 const res=await fetch("http://127.0.0.1:38471"+route,{method,headers:{authorization:"Bearer "+secret,"content-type":"application/json"},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error(route+" HTTP "+res.status+" "+(await res.text()).slice(0,140));
 return res.json();
}
async function start(){
 agent=spawn(process.execPath,["index.js"],{cwd:directory,env,stdio:["ignore","pipe","pipe"]});
 for(const stream of [agent.stdout,agent.stderr])stream.on("data",chunk=>{output=(output+chunk).slice(-2400);});
 for(let i=0;i<60;i++){
  if(agent.exitCode!==null)throw Error("Agent exited "+output.replaceAll(secret,"[hidden]").slice(-680));
  try{await api("/managed");return;}catch{await wait(150);}
 }
 throw Error("Agent not ready");
}
async function stop(){
 if(agent?.exitCode===null){const closed=once(agent,"exit");agent.kill();await closed;}
}
async function verify(room){
 const id=room.communityServerId;
 for(let i=0;i<80;i++){
  const {jobs,rooms}=await api("/managed");
  if(jobs[id]?.status==="failed")throw Error(jobs[id].error);
  const r=rooms.find(x=>x.communityServerId===id);
  if(r && jobs[id]?.status==="running"){
    const result=await api("/managed/"+id+"/players");
    if(result.maxPlayers===room.settings.maxPlayers && result.players===0){
      assert.equal(r.rcon,"quake3");
      console.log(room.editionSlug,r.port,r.pid,result.maxPlayers);
      return r;
    }
  }
  await wait(250);
 }
 throw Error("Room not ready: "+room.editionSlug);
}
try{
 await start();
 for(const room of rooms)await api("/managed","POST",room);
 const before=await Promise.all(rooms.map(verify));
 assert.notEqual(before[0].port,before[1].port);
 await stop();await start();
 const after=await Promise.all(rooms.map(verify));
 for(const [i,r] of after.entries()){assert.equal(r.pid,before[i].pid);assert.equal(r.roomId,before[i].roomId);}
 console.log("Recovered both original processes");
}finally{
 for(const r of rooms)await api("/managed/"+r.communityServerId,"DELETE").catch(()=>{});
 await stop();
}
const leftovers=fs.readdirSync("/tmp").filter(name=>name.startsWith("pb-jk2-room-")&&!previousHomes.has(name));
assert.deepEqual(leftovers,[],"Temporary credentials survived room release");
console.log("Temporary rooms removed");
