import {randomUUID,createHash} from "node:crypto";
import mongoose from "mongoose";
import {GetObjectCommand, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command} from "@aws-sdk/client-s3";
import {getSignedUrl} from "@aws-sdk/s3-request-presigner";
import {s3ArchiveClient,s3ArchiveConfig} from "../mirrors/s3Archive";
import Notification from "../models/Notification";
import PlatformEvent from "../models/PlatformEvent";
import {campaignTable} from "./campaignStore";
import {DAY,matches,pilot,storyFor,type RecapTicket} from "./recapPolicy";

type Media="source"|"video"|"poster";
type Digest={sha:string;bytes:number};
type Task=RecapTicket&{
  _id:string;status:"uploading"|"queued"|"rendering"|"ready"|"withdrawn";
  source?:Digest;tries:number;lease?:string;until?:number;readyAt?:number;
  seconds?:number;metrics?:Record<string,number>;notified?:boolean;cleaned?:boolean;
  profileApprovals?:string[];
  nextClean:number;plays?:number;retryNotice?:number;
};
export type WorkerMessage={action:string;id?:string;lease?:string;event?:string;match?:string;attempt?:string;
  source?:Digest;video?:Digest;poster?:Digest;seconds?:number;metrics?:Record<string,number>};
const identity=(t:RecapTicket)=>[t.event,t.chapter,t.attempt,t.match,t.version].join("-");
const prefix=(j:Task)=>"campaign-recaps/v1/"+j._id+"/";
const pathFor=(j:Task,m:Media)=>prefix(j)+(m==="source"?"server.orarep":j.lease+(m==="video"?".mp4":".jpg"));
const mime={source:"application/octet-stream",video:"video/mp4",poster:"image/jpeg"};
async function jobs(){
  await campaignTable();
  return mongoose.connection.db!.collection<Task>("campaign_video_jobs");
}
function storage(){
  const config=s3ArchiveConfig();
  if(!config)throw Error("Archive is unavailable");
  return {client:s3ArchiveClient(config),Bucket:config.bucket};
}
async function sign(j:Task,m:Media,bytes?:number){
  const {client,Bucket}=storage();
  const Key=pathFor(j,m);
  if(bytes)return getSignedUrl(client,new PutObjectCommand({Bucket,Key,ContentLength:bytes,ContentType:mime[m],
    CacheControl:"private, no-store",IfNoneMatch:"*"}),{expiresIn:300,signableHeaders:new Set(["content-length","content-type","if-none-match","cache-control"])});
  return getSignedUrl(client,new GetObjectCommand({Bucket,Key,ResponseCacheControl:"private, no-store",
    ResponseContentType:mime[m]}),{expiresIn:300});
}
async function verify(j:Task,m:Media,d:Digest){
  const {client,Bucket}=storage();
  const res=await client.send(new GetObjectCommand({Bucket,Key:pathFor(j,m)}),{abortSignal:AbortSignal.timeout(45000)});
  if(!res.Body)throw Error("Missing media");
  const hash=createHash("sha256");
  let size=0,header=Buffer.alloc(0);
  for await(const chunk of res.Body as AsyncIterable<Buffer>){
    size+=chunk.length;
    if(size>d.bytes)throw Error("Unexpected object length");
    if(header.length<16)header=Buffer.concat([header,chunk.subarray(0,16)]).subarray(0,16);
    hash.update(chunk);
  }
  if(size!==d.bytes||hash.digest("hex")!==d.sha||
     (m==="video"&&header.toString("ascii",4,8)!=="ftyp")||
     (m==="poster"&&header.readUInt16BE(0)!==0xffd8))throw Error("Invalid media");
}
async function record(event:string){
  const table=await campaignTable();
  const doc=await table.findOne({_id:event,"runner.party":{$exists:true}},
    {projection:{campaign:1,videoRequests:1}});
  if(!doc?.videoRequests||!await PlatformEvent.exists({_id:event,eventType:"campaign",status:{$ne:"cancelled"}}))return null;
  return doc;
}
async function current(j:Task,requireEnabled=true){
  const doc=await record(j.event);
  const ticket=doc?.videoRequests?.[j.chapter];
  if(!doc||!ticket||identity(ticket)!==j._id||!matches(doc.campaign,j)||(requireEnabled&&!pilot(doc.campaign)))return null;
  return doc.campaign;
}
export function leaseValid(job:Pick<Task,"status"|"lease"|"until"|"created">,lease:string|undefined,now:number){
  return job.status==="rendering"&&!!lease&&lease===job.lease&&(job.until??0)>now&&now-job.created<DAY;
}
export async function runWorker(input:WorkerMessage){
  const table=await jobs(),now=Date.now();
  if(input.action==="offer"){
    const doc=await record(input.event!);
    const t=Object.values(doc?.videoRequests??{}).find(t=>t.attempt===input.attempt&&t.match===input.match);
    if(!doc||!t||!pilot(doc.campaign)||!matches(doc.campaign,t)||now-t.created>=DAY)return {skip:true};
    const id=identity(t);
    const job=await table.findOneAndUpdate({_id:id},{$setOnInsert:{...t,status:"uploading",tries:0,
      nextClean:t.created+DAY,source:input.source}},{upsert:true,returnDocument:"after"});
    if(job?.status==="withdrawn")return {done:true};
    if(!job||job.source?.sha!==input.source?.sha)throw Error("Wrong source");
    if(job.status!=="uploading")return {done:true};
    return {id,put:await sign(job,"source",input.source!.bytes)};
  }
  if(input.action==="claim"){
    if(!process.env.PLAYBOUND_RECAP_EVENTS)return {};
    // Old queued work must never occupy the renderer at the expense of a new duel.
    const job=await table.findOneAndUpdate({created:{$gt:now-2*3600000},tries:{$lt:2},
      $or:[{status:"queued"},{status:"rendering",until:{$lt:now}}]},
      {$set:{status:"rendering",lease:randomUUID(),until:now+40*60000},$inc:{tries:1}},
      {sort:{created:1},returnDocument:"after"});
    if(!job)return {};
    const c=await current(job);
    if(!c){
      await table.updateOne({_id:job._id,lease:job.lease},{$set:{status:"withdrawn",nextClean:now+10*60000}});
      return {};
    }
    return {id:job._id,lease:job.lease,source:job.source,download:await sign(job,"source"),story:storyFor(c,job),
      map:c.chapters[job.chapter].mapId,match:job.match,queueMs:now-job.created};
  }
  const j=await table.findOne({_id:input.id!});
  if(!j||!await current(j))throw Error("Job unavailable");
  if(input.action==="stored"&&j.created>now-DAY){
    if(j.status==="uploading"){
      await verify(j,"source",j.source!);
      await table.updateOne({_id:j._id,status:"uploading"},{$set:{status:"queued"}});
    }
    return {done:true};
  }
  if(!leaseValid(j,input.lease,now))throw Error("Expired run");
  const guard={_id:j._id,status:"rendering" as const,lease:input.lease};
  if(input.action==="fail"){
    const retry=j.tries<2;
    await table.updateOne(guard,{$set:{status:retry?"queued":"withdrawn",nextClean:retry?j.created+DAY:now+10*60000}});
    return {done:true};
  }
  if(input.action==="export")return {
    video:await sign(j,"video",input.video!.bytes),poster:await sign(j,"poster",input.poster!.bytes)};
  if(input.action!=="finish")throw Error("Unknown operation");
  await Promise.all([verify(j,"video",input.video!),verify(j,"poster",input.poster!)]);
  if(!await current(j))throw Error("Result changed");
  const readyAt=Date.now();
  const updated=await table.updateOne({...guard,until:{$gt:readyAt},created:{$gt:readyAt-DAY}},
    {$set:{status:"ready",readyAt,seconds:input.seconds,metrics:input.metrics,notified:false,nextClean:readyAt+3*DAY}});
  if(!updated.matchedCount)throw Error("Cancelled run");
  return {done:true};
}

async function notify(j:Task){
  const c=await current(j,false);
  if(!c){
    await (await jobs()).updateOne({_id:j._id,status:"ready"},{$set:{status:"withdrawn",nextClean:Date.now()}});
    return;
  }
  const ch=c.chapters[j.chapter];
  for(const player of c.players.filter(p=>!p.bot)){
    const key={userId:player.id,dedupeKey:"campaign-video-"+j.event+"-"+j.chapter};
    await Notification.updateOne(key,{$setOnInsert:{...key,type:"campaign_highlights",
      title:ch.name+" highlights are ready",body:"Watch your private "+c.name+" recap.",
      href:"/events/"+j.event+"#highlights-"+j.chapter,meta:{eventId:j.event,chapter:j.chapter}}},{upsert:true});
  }
  const marked=await (await jobs()).updateOne({_id:j._id,status:"ready"},{$set:{notified:true}});
  if(!marked.matchedCount)await removeNotice(j);
}
async function removeNotice(j:RecapTicket){
  await Notification.deleteMany({type:"campaign_highlights",dedupeKey:"campaign-video-"+j.event+"-"+j.chapter});
}
export async function sweepRecaps(){
  const table=await jobs(),now=Date.now();
  await table.updateMany({status:{$in:["uploading","queued","rendering"]},created:{$lte:now-2*3600000},
    $or:[{until:{$exists:false}},{until:{$lte:now}}]},{$set:{status:"withdrawn",nextClean:now+10*60000}});
  for(const j of await table.find({status:"ready",notified:false,readyAt:{$gt:now-30*DAY},
    $or:[{retryNotice:{$exists:false}},{retryNotice:{$lte:now}}]}).limit(8).toArray()){
    try{await notify(j);}catch{
      await table.updateOne({_id:j._id},{$set:{retryNotice:now+600000}});
      console.warn("[campaign] Highlight notification deferred");
    }
  }
  for(const j of await table.find({nextClean:{$lte:now},cleaned:{$ne:true}}).sort({nextClean:1}).limit(8).toArray()){
    try{
      await clean(j,now);
    }catch{
      await table.updateOne({_id:j._id,nextClean:j.nextClean},{$set:{nextClean:now+600000}});
      console.warn("[campaign] Highlight retention retry");
    }
  }
}
async function clean(j:Task,now:number){
    const table=await jobs();
    const keep=j.status==="ready" && (j.readyAt??0)>now-30*DAY;
    if(!keep){
      const res=await table.updateOne({_id:j._id,status:j.status,nextClean:j.nextClean},{$set:{status:"withdrawn"}});
      if(!res.matchedCount)return;
      await removeNotice(j);
    }
    const {client,Bucket}=storage();
    const listing=await client.send(new ListObjectsV2Command({Bucket,Prefix:prefix(j),MaxKeys:16}));
    for(const item of listing.Contents??[]){
      if(!item.Key?.startsWith(prefix(j)))continue;
      if(keep&&[pathFor(j,"poster"),pathFor(j,"video")].includes(item.Key))continue;
      await client.send(new DeleteObjectCommand({Bucket,Key:item.Key}));
    }
    if(!listing.IsTruncated)await table.updateOne({_id:j._id,status:keep?"ready":"withdrawn"},
      {$set:keep?{nextClean:j.readyAt!+30*DAY}:{cleaned:true}});
}

export async function playerRecap(event:string,member:string,index:number,action:string){
  const doc=await record(event);
  const t=doc?.videoRequests?.[index];
  if(!t||!doc||!matches(doc.campaign,t)||!doc.campaign.players.some(p=>p.id===member&&!p.bot))return {};
  const table=await jobs(),now=Date.now(),id=identity(t);
  if(action==="remove"){
    await table.updateOne({_id:id},{$setOnInsert:{...t,tries:0},$set:{status:"withdrawn",nextClean:now+10*60000,cleaned:false}},{upsert:true});
    await removeNotice(t);
    return {};
  }
  const j=await table.findOne({_id:id});
  if(j?.status==="ready"&&j.readyAt!>now-30*DAY){
    if(action==="watch"){
      const url=await sign(j,"video");
      const result=await table.updateOne({_id:id,status:"ready",readyAt:j.readyAt},{$inc:{plays:1}});
      return result.matchedCount?{url}:{};
    }
    return {state:"ready",seconds:j.seconds,poster:await sign(j,"poster")};
  }
  if(now-t.created<2*3600000&&(!j||j.status==="uploading"||j.status==="queued"||
     (j.status==="rendering"&&(j.tries<2||j.until!>now))))return {state:"preparing"};
  return {};
}

// Recording a replay never grants permission to publish it. Approvals belong
// to a particular rendered job, not to the chapter number or the campaign.
type ProfileAction = {action:"list"} | {action:"watch"|"share"|"hide";clip:string};
function clipId(job:Task){
  return createHash("sha256").update(job._id+"|"+job.lease).digest("hex");
}
export async function profileRecaps(owner:string,viewer:string|null,input:ProfileAction){
  const own=viewer===owner;
  if(!own && (input.action==="share" || input.action==="hide"))return {};
  const table=await campaignTable();
  const cutoff=Date.now()-30*DAY;
  const entries=await table.find({"campaign.players.id":owner,"runner.party":{$exists:true},videoRequests:{$exists:true}},
    {projection:{campaign:1,videoRequests:1}}).toArray();
  const byEvent=new Map(entries.map(doc=>[doc._id,doc]));
  if(!entries.length)return {clips:[]};
  const media=await jobs();
  const ready=await media.find({event:{$in:[...byEvent.keys()]},status:"ready",readyAt:{$gt:cutoff}})
    .sort({readyAt:-1}).toArray();
  if(!ready.length)return {clips:[]};
  const events=await PlatformEvent.find({_id:{$in:ready.map(job=>job.event)},eventType:"campaign",status:{$ne:"cancelled"}})
    .select("_id").lean();
  const valid=new Set(events.map(e=>String(e._id)));
  const clips=[];
  for(const job of ready){
    const doc=byEvent.get(job.event);
    const ticket=doc?.videoRequests?.[job.chapter];
    if(!doc || !ticket || !valid.has(job.event) || identity(ticket)!==job._id ||
      !job.lease || !job.readyAt || !matches(doc.campaign,job))continue;
    const players=doc.campaign.players.filter(p=>!p.bot).map(p=>p.id);
    if(!players.includes(owner))continue;
    const clip=clipId(job);
    if(input.action!=="list" && input.clip!==clip)continue;
    const shared=players.every(p=>job.profileApprovals?.includes(p));
    if(!own && !shared)continue;
    const guard={_id:job._id,status:"ready" as const,lease:job.lease,readyAt:job.readyAt};
    if(input.action==="share" || input.action==="hide"){
      const result=await media.updateOne(guard,input.action==="share"?
        {$addToSet:{profileApprovals:owner}}:{$pull:{profileApprovals:owner}});
      return {ok:!!result.matchedCount};
    }
    if(input.action==="watch"){
      const url=await sign(job,"video");
      const counted=await media.updateOne({...guard,...(own?{}:{profileApprovals:{$all:players}})},{$inc:{plays:1}});
      return counted.matchedCount?{url}:{};
    }
    clips.push({clip,group:createHash("sha256").update(job.event).digest("hex").slice(0,20),
      campaign:doc.campaign.name,game:doc.campaign.gameSlug,mission:job.chapter+1,
      title:doc.campaign.chapters[job.chapter].name,seconds:job.seconds,readyAt:job.readyAt,
      expires:job.readyAt+30*DAY,shared,...(own?{approved:!!job.profileApprovals?.includes(owner)}:{}),
      poster:await sign(job,"poster")});
  }
  return {clips};
}
