import mongoose from "mongoose";
import {createHash, randomUUID} from "node:crypto";
import Library from "@/lib/models/OwnedStoreLibrary";
import {ownedStoreActions,ownedStoreSlug,type OwnedStoreGame} from "@/lib/ownedStoreGames";

type Device={_id:string;userId:string;name:string;credential:string;installed:string[];seen:number};
type Job={_id:string;jobId:string;device:string;userId:string;product:string;connectionId:string;revision:number;
  state:"queued"|"sent"|"opened"|"failed"|"complete";expires:Date};
const devices=()=>mongoose.connection.collection<Device>("storeinstalldevices");
const jobs=()=>mongoose.connection.collection<Job>("storeinstalljobs");
export const credentialId=(authorization:string)=>createHash("sha256").update(authorization).digest("hex");

let indexes:Promise<unknown>|undefined;
async function ready(){
  indexes??=Promise.all([
    devices().createIndex({userId:1,credential:1},{unique:true}),
    jobs().createIndex({expires:1},{expireAfterSeconds:0}),
    jobs().createIndex({userId:1,device:1,state:1}),
  ]).catch(e=>{indexes=undefined;throw e});
  await indexes;
}
export async function register(userId:string,credential:string,name:string,installed:string[]){
  await ready();
  const row=await devices().findOneAndUpdate({userId,credential},
    {$set:{name,installed,seen:Date.now()},$setOnInsert:{_id:randomUUID()}},{upsert:true,returnDocument:"after"});
  return {id:row!._id};
}
export async function targets(userId:string){
  await ready();
  const list=await devices().find({userId},{projection:{credential:0,userId:0}}).sort({seen:-1}).toArray();
  const status=await jobs().find({userId,expires:{$gt:new Date()}},{projection:{_id:0,device:1,product:1,jobId:1,state:1,expires:1}}).toArray();
  return {devices:list.map(({_id,...device})=>({...device,id:_id})),jobs:status};
}
export async function forget(userId:string,id:string){
  await devices().deleteOne({userId,_id:id});
  await jobs().deleteMany({userId,device:id});
  return {ok:true};
}
// Only exact, safe product IDs recorded on this user's active connections.
// The device receives data, never an executable, path, protocol or command.
async function productFor(userId:string,product:string,job?:Job) {
  const ids=/^custom-(steam|gog|epic)-([\w-][\w.-]{0,127})$/.exec(product);
  if(!ids)return;
  const filter={userId,libraryOff:{$ne:true},"games.id":ids[2],...(job?{_id:job.connectionId,revision:job.revision||{$in:[0,null]}}:{})};
  const rows=await Library.find(filter).select("games.id games.store games.epicArtifact revision").lean<{
    _id:mongoose.Types.ObjectId;revision?:number;games:OwnedStoreGame[];
  }[]>();
  for(const row of rows){
    const game=row.games.find(g=>g.id===ids[2]&&ownedStoreSlug(g)===product&&ownedStoreActions(g).length);
    if(game)return {game:{id:game.id,store:game.store,epicArtifact:game.epicArtifact},connectionId:String(row._id),revision:row.revision??0};
  }
}
export async function enqueue(userId:string,device:string,product:string){
  await ready();
  const pc=await devices().findOne({_id:device,userId});
  if(!pc||pc.installed.includes(product))return {error:"Choose a connected computer where this game isn’t installed."};
  const match=await productFor(userId,product);
  if(!match)return {error:"This game isn’t available from your connected stores."};
  const _id=credentialId([userId,device,product].join("|"));
  const doc:Job={_id,userId,device,product,jobId:randomUUID(),connectionId:match.connectionId,revision:match.revision,
    state:"queued",expires:new Date(Date.now()+30*60_000)};
  try{
    await jobs().replaceOne({_id,$or:[{expires:{$lte:new Date()}},{state:"failed"}]},doc,{upsert:true});
  }catch(e){if((e as {code?:number}).code!==11000)throw e;}
  const current=await jobs().findOne({_id,userId});
  return {jobId:current?.jobId,state:current?.state};
}
export async function cancel(userId:string,jobId:string){
  const removed=await jobs().deleteOne({userId,jobId,state:"queued"});
  return removed.deletedCount?{ok:true}:{error:"This request has already left the queue."};
}
export async function poll(userId:string,credential:string,device:string,installed?:string[]){
  const pc=await devices().findOneAndUpdate({_id:device,userId,credential},
    {$set:{seen:Date.now(),...(installed?{installed}:{})}},{returnDocument:"after"});
  if(!pc)return {disabled:true};
  if(installed){
    // Reinstalling after removal must not return the previous completed request.
    await jobs().deleteMany({userId,device,state:"complete",product:{$nin:installed}});
  }
  if(installed?.length)await jobs().updateMany({userId,device,product:{$in:installed},state:{$in:["queued","sent","opened"]}},{$set:{state:"complete"}});
  const active={userId,device,state:"queued" as const,expires:{$gt:new Date()}};
  const job=await jobs().findOne(active,{sort:{expires:1}});
  if(!job)return {};
  const match=await productFor(userId,job.product,job);
  if(!match){await cancel(userId,job.jobId);return {};}
  // Only the winning poll gets the handoff. Never retry an ambiguous delivery.
  const sent=await jobs().updateOne({...active,expires:{$gt:new Date()},jobId:job.jobId},{$set:{state:"sent"}});
  if(!sent.modifiedCount || !await devices().findOne({_id:device,userId,credential}))return {};
  return {jobId:job.jobId,game:match.game};
}
export async function acknowledge(userId:string,credential:string,device:string,jobId:string,opened:boolean){
  if(!await devices().findOne({_id:device,userId,credential}))return {disabled:true};
  await jobs().updateOne({userId,device,jobId,state:"sent",expires:{$gt:new Date()}},{$set:{state:opened?"opened":"failed"}});
  return {ok:true};
}
