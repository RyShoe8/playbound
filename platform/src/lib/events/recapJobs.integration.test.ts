import {beforeAll,afterAll,it,vi,expect} from "vitest";
import {createHash} from "node:crypto";
import mongoose,{Types} from "mongoose";
import {MongoMemoryServer} from "mongodb-memory-server";
import {scheduleMissions} from "./campaignMissions";
import {automation,newRunner} from "./campaignAutomation";
import {campaignTable} from "./campaignStore";
import {runWorker,playerRecap,sweepRecaps,profileRecaps} from "./recapJobs.server";
import {POST} from "../../app/api/internal/campaign-recaps/route";
import Notification from "../models/Notification";
import {DAY} from "./recapPolicy";

const files=new Map<string,Buffer>();
vi.mock("@/lib/db",()=>({default:async()=>{if(!mongoose.connection.db)throw Error("No ephemeral database");}}));
vi.mock("../mirrors/s3Archive",()=>({s3ArchiveConfig:()=>({bucket:"test"}),s3ArchiveClient:()=>({
  send:async(cmd:{input:{Key:string;Prefix:string}})=>{
    const {Key,Prefix}=cmd.input;
    if(cmd.constructor.name==="ListObjectsV2Command")
      return {Contents:[...files.keys()].filter(k=>k.startsWith(Prefix)).map(Key=>({Key}))};
    if(cmd.constructor.name==="DeleteObjectCommand")return files.delete(Key);
    if(!files.has(Key))throw Error("Absent");
    return {Body:[files.get(Key)]};
  }
})}));
vi.mock("@aws-sdk/s3-request-presigner",()=>({getSignedUrl:async(_:unknown,c:{input:{Key:string}})=>c.input.Key}));
const uid=()=>String(new Types.ObjectId());
const ids=[uid(),uid()];
const digest=(b:Buffer)=>({sha:createHash("sha256").update(b).digest("hex"),bytes:b.length});
let db:MongoMemoryServer;
beforeAll(async()=>{
  db=await MongoMemoryServer.create();
  await mongoose.connect(db.getUri("recap_test"));
  vi.stubEnv("PLAYBOUND_RECAP_EVENTS","");
  vi.stubEnv("RECAP_INGEST_TOKEN","a".repeat(32));
  vi.stubEnv("RECAP_RENDER_TOKEN","b".repeat(32));
},60000);
afterAll(async()=>{vi.unstubAllEnvs();await mongoose.disconnect();await db?.stop();});

async function accepted(){
  const event=uid(),start=Date.now()-130000;
  vi.stubEnv("PLAYBOUND_RECAP_EVENTS",event);
  const table=await campaignTable();
  const campaign=scheduleMissions("openra",event,ids[0],ids.map((id,i)=>({id,name:"Commander "+i})),new Date(start));
  await table.insertOne({_id:event,campaign,runner:newRunner(event)});
  await mongoose.connection.db!.collection("platformevents").insertOne({_id:new Types.ObjectId(event),eventType:"campaign",status:"live"});
  const map=campaign.chapters[0].mapId;
  const stamp=(ms:number)=>new Date(start+ms).toISOString().slice(0,19).replace("T"," ").replaceAll(":","-");
  const meta=Buffer.from(["Root:","\tMod: ra","\tVersion: "+campaign.build,"\tMapUid: "+map,
    "\tStartTimeUtc: "+stamp(1000),"\tEndTimeUtc: "+stamp(121000),...ids.flatMap((_,i)=>[
      "Player@"+i+":","\tClientIndex: "+i,"\tTeam: 0","\tIsHuman: True","\tIsBot: False","\tFingerprint: abc"+i,
      "\tOutcome: "+(i?"Lost":"Won"),"\tOutcomeTimestampUtc: "+stamp(120000)])].join("\n")+"\n");
  const n=(v:number)=>{const b=Buffer.alloc(4);b.writeInt32LE(v);return b;};
  const raw=Buffer.concat([Buffer.alloc(1024),n(-1),n(1),n(meta.length),meta,n(meta.length+4),n(-2)]);
  const host=async()=>({host:"127.0.0.1",port:1234,running:true,report:{tail:raw.toString("base64"),
    players:ids.map((id,i)=>({profile:42+i,clientIndex:i,fingerprint:"abc"+i}))}});
  const app=automation(table,host);
  for(const [i,id] of ids.entries())await app.tick(event,start,{id,ready:true,profile:42+i,highlights:true});
  await app.tick(event,start+125000);
  const saved=await table.findOne({_id:event});
  expect(saved!.campaign.next).toBe(1);
  const attempt=saved!.campaign.chapters[0].evidence!.attempt;
  const offer={action:"offer",event,attempt,match:digest(meta).sha,source:digest(raw)};
  const slot=await runWorker(offer) as {id:string;put:string};
  expect(slot.put).toMatch(/server.orarep$/);
  files.set(slot.put,raw);
  await runWorker({action:"stored",id:slot.id});
  expect(await runWorker(offer)).toEqual({done:true});
  return {id:slot.id,event};
}

it("isolates ingestion from render access",async()=>{
  for(const token of ["","a".repeat(32)]){
    const res=await POST(new Request("http://localhost",{method:"POST",body:'{"action":"claim"}',headers:{authorization:"Bearer "+token}}));
    expect(res.status).toBe(token?400:403);
  }
});
it("survives an interrupted worker, verifies output, publishes once, expires and limits playback",async()=>{
  const {id,event}=await accepted();
  const first=await runWorker({action:"claim"}) as {lease:string};
  expect(await runWorker({action:"claim"})).toEqual({});
  await runWorker({action:"fail",id,lease:first.lease});
  const current=await runWorker({action:"claim"}) as {lease:string};
  await expect(runWorker({action:"fail",id,lease:first.lease})).rejects.toThrow("Expired");
  const video=Buffer.from("0000ftypmedia"),poster=Buffer.from([255,216,255,217]);
  const spec={id,lease:current.lease,video:digest(video),poster:digest(poster),seconds:60};
  const put=await runWorker({...spec,action:"export"}) as {video:string;poster:string};
  files.set(put.poster,poster);
  files.set(put.video,Buffer.from("0000ftypwrong"));
  await expect(runWorker({...spec,action:"finish"})).rejects.toThrow("Invalid media");
  files.set(put.video,video);
  await runWorker({...spec,action:"finish"});
  await expect(runWorker({...spec,action:"finish"})).rejects.toThrow("Expired");
  expect(await playerRecap(event,uid(),0,"watch")).toEqual({});
  expect(await playerRecap(event,ids[0],0,"watch")).toEqual({url:put.video});
  const [a,b]=ids;
  const list=await profileRecaps(a,a,{action:"list"});
  expect(list.clips).toHaveLength(1);
  const clip=list.clips![0].clip;
  expect(list.clips![0]).toMatchObject({shared:false,approved:false,mission:1});
  expect(await profileRecaps(a,null,{action:"list"})).toEqual({clips:[]});
  expect(await profileRecaps(a,b,{action:"share",clip})).toEqual({});
  await profileRecaps(a,a,{action:"share",clip});
  expect(await profileRecaps(a,null,{action:"watch",clip})).not.toHaveProperty("url");
  await profileRecaps(b,b,{action:"share",clip});
  expect(await profileRecaps(a,null,{action:"watch",clip})).toEqual({url:put.video});
  expect((await profileRecaps(b,uid(),{action:"list"})).clips).toHaveLength(1);
  await profileRecaps(b,b,{action:"hide",clip});
  expect(await profileRecaps(a,null,{action:"list"})).toEqual({clips:[]});
  expect(await profileRecaps(b,b,{action:"watch",clip})).toEqual({url:put.video});
  await sweepRecaps();await sweepRecaps();
  expect(await Notification.countDocuments({"meta.eventId":event})).toBe(2);
  const now=Date.now();
  const clock=vi.spyOn(Date,"now").mockReturnValue(now+4*DAY);
  try{
    await sweepRecaps();
    expect(files.size).toBe(2);
    clock.mockReturnValue(now+31*DAY);
    expect(await profileRecaps(a,a,{action:"list"})).toEqual({clips:[]});
    await sweepRecaps();
    expect(files.size).toBe(0);
    expect(await Notification.countDocuments({"meta.eventId":event})).toBe(0);
    expect(await playerRecap(event,ids[0],0,"watch")).toEqual({});
  }finally{clock.mockRestore();}
},30000);
it("revocation prevents late publication and keeps the score",async()=>{
  const {id,event}=await accepted();
  const run=await runWorker({action:"claim"}) as {lease:string};
  await playerRecap(event,ids[1],0,"remove");
  await expect(runWorker({action:"fail",id,lease:run.lease})).rejects.toThrow("Expired");
  expect(await playerRecap(event,ids[0],0,"status")).toEqual({});
  expect((await (await campaignTable()).findOne({_id:event}))!.campaign.next).toBe(1);
});
it("reclaims an abandoned worker once and drops overdue work before a claim",async()=>{
  const {id,event}=await accepted();
  const first=await runWorker({action:"claim"}) as {lease:string};
  const table=mongoose.connection.db!.collection<{_id:string;until:number;created:number;status:string}>("campaign_video_jobs");
  await table.updateOne({_id:id},{$set:{until:Date.now()-100}});
  const retry=await runWorker({action:"claim"}) as {lease:string};
  expect(retry.lease).toBeTruthy();
  expect(retry.lease).not.toBe(first.lease);
  await table.updateOne({_id:id},{$set:{until:Date.now()-100,created:Date.now()-3*3600000}});
  expect(await runWorker({action:"claim"})).toEqual({});
  await sweepRecaps();
  expect((await table.findOne({_id:id}))?.status).toBe("withdrawn");
  expect(await playerRecap(event,ids[0],0,"status")).toEqual({});
});
it("drops a cancelled campaign without publishing a clip",async()=>{
  const {event}=await accepted();
  await mongoose.connection.db!.collection("platformevents").updateOne({_id:new Types.ObjectId(event)},{$set:{status:"cancelled"}});
  expect(await runWorker({action:"claim"})).toEqual({});
  expect(await playerRecap(event,ids[0],0,"watch")).toEqual({});
  expect(await Notification.countDocuments({"meta.eventId":event})).toBe(0);
});
