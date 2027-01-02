import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createServer} from "node:http";
import {once} from "node:events";
import {trialCapture,trialObserver} from "./campaignTrialCapture.js";

const witness={attempt:"attempt",instance:"process",map:"map",build:"build",started:1,ended:2,completed:true,uninterrupted:true};
const active={...witness,testSpawn:true,editionSlug:"official"};
const binding={id:"room",instance:witness.instance};

for (const gameSlug of ["team-fortress-2", "counter-strike-source"])
test(gameSlug + " reads only a private bounded final segment and rejects room replacement",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"pb-trial-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const scoreSegment=join(dir,"final.log");
  const observer=trialObserver({gameSlug,scoreSegment,closedMatch:()=>witness});
  let room={...active,gameSlug,observer};
  const read=trialCapture(id=>id==="room"?room:undefined);
  await writeFile(scoreSegment,"Team totals");
  assert.equal((await read(binding,"attempt")).scores,"Team totals");
  await assert.rejects(read({...binding,id:"other"},"attempt"));
  await writeFile(scoreSegment,"x".repeat(2049));
  await assert.rejects(read(binding,"attempt"),/Invalid final segment/);
  observer.finalScores=async()=>{room={...room};return "same port";};
  await assert.rejects(read(binding,"attempt"),/room changed/);
});

test("reads the Red Eclipse history locally and refuses redirects",async t=>{
  let redirect=false;
  const server=createServer((req,res)=>{
    if(req.url!=="/matches") return res.writeHead(404).end();
    if(redirect) return res.writeHead(302,{Location:"/other"}).end();
    res.end('[{"map":"map"}]');
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const gameSlug="red-eclipse";
  const observer=trialObserver({gameSlug,historyPort:server.address().port,closedMatch:()=>witness});
  const room={...active,gameSlug,observer};
  const read=trialCapture(()=>room);
  assert.deepEqual((await read(binding,"attempt")).history,[{map:"map"}]);
  redirect=true;
  await assert.rejects(read(binding,"attempt"));
  assert.throws(()=>trialObserver({gameSlug,historyPort:"host",closedMatch:()=>witness}));
});
