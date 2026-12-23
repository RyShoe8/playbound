import { attachCatalogMatches } from "./storeCatalog";
import mongoose from "mongoose";
import { createHash } from "node:crypto";
import dbConnect from "../db";
import Library from "../models/OwnedStoreLibrary";
import type { PlatformGame, PlatformSummary } from "../gameActivity/platformAchievements";
import type { ProfileAudience } from "../gameActivity/profile";
import { ownedStoreKey, type OwnedStoreGame } from "../ownedStoreGames";
import { importSteamProfile, SteamProfileHidden, steamIdentity, type SteamSummary } from "../gameActivity/steamProfile";

export const STEAM_SYNC_INTERVAL = 12 * 60 * 60 * 1000;
const RETRY_DELAY = 15 * 60 * 1000;
type ProfileSettings = {
  _id: string;
  sharing?: ProfileAudience;
  steam?: SteamSummary;
  platformSummary?: PlatformSummary;
  platformGames?: PlatformGame[];
  steamLibrary?: OwnedStoreGame[];
  steamLibraryHidden?: boolean;
  steamSyncAfter?: number;
  steamSyncIssue?: boolean;
};

export async function profileSettings() {
  await dbConnect();
  return mongoose.connection.collection<ProfileSettings>("gamingprofiles");
}
type Row = {
  _id: mongoose.Types.ObjectId;
  source: string; games: OwnedStoreGame[]; updatedAt?: Date; snapshotAt?: Date;
  steamId?: string; steam?: SteamSummary; selectedAt?:number; progressSummary?:PlatformSummary;
  libraryOff?:boolean; achievements?:boolean; revision?:number;
  syncAfter?:number; syncIssue?:boolean; retryUntil?:number; accountRef?:string; syncDevice?:string; label?:string;
};
type Source = {source:string;games:OwnedStoreGame[];updatedAt?:Date;connectionId?:string};
export const accountSource = (provider:string,id:string) =>
  provider+"-"+createHash("sha256").update(id).digest("hex");
const warning = "We couldn’t refresh Steam. Check that Game details are public on Steam. Your other games are still here.";
const duplicate = (error:unknown) => (error as {code?:number})?.code === 11000;
const flights=new Map<string,Promise<unknown>>();
export function singleFlight<T>(key:string, work:()=>Promise<T>):Promise<T>{
  const active=flights.get(key);
  if(active)return active as Promise<T>;
  const result=work().finally(()=>flights.delete(key));
  flights.set(key,result);
  return result;
}

// One durable row per PlayBound user + provider + external account. The existing
// (userId, source) unique index also covers concurrent callbacks from two PCs.
async function seed(userId:string, source:string, fields:Partial<Row>){
  try {
    await Library.updateOne({userId,source},{$setOnInsert:{...fields,revision:0}},{upsert:true,timestamps:false});
  } catch(error){if(!duplicate(error))throw error;}
}

async function readRows(userId:string){
  return Library.find({userId}).select("-progress").sort({selectedAt:-1,_id:1}).lean<Row[]>();
}

// Only this user's two old Steam locations are read. Copy before retiring
// either legacy value. A racing writer cannot overwrite a newer connection.
export async function storeRows(userId:string):Promise<Row[]>{
  const profiles=await profileSettings();
  const [rows,profile]=await Promise.all([readRows(userId),profiles.findOne({_id:userId}, {
    projection:{steam:1,steamLibrary:1,steamLibraryHidden:1,steamSyncAfter:1,steamSyncIssue:1}
  })]);
  const old=rows.find(r=>r.source==="steam"&&r.steamId);
  if(!old&&!profile?.steam)return rows;
  const ids=new Set([old?.steamId,profile?.steam?.steamId]);
  for(const id of ids){
    if(!id)continue;
    const p=profile?.steam?.steamId===id?profile:undefined;
    const manual=old?.steamId===id?old:undefined;
    const newer=!!manual?.games?.length&&(!p?.steamLibrary?.length||Number(manual.updatedAt)>Number(p.steam?.updated));
    const hidden=!!p?.steamLibraryHidden;
    await seed(userId,accountSource("steam",id),{
      steamId:id,steam:p?.steam,selectedAt:p?.steam?.updated||0,libraryOff:hidden,
      games:hidden?[]:newer?manual!.games:p?.steamLibrary??[],
      label:p?"steam-profile":"steam",snapshotAt:newer?manual?.updatedAt:p?.steam?new Date(p.steam.updated):undefined,
      syncAfter:(newer?manual?.syncAfter:p?.steamSyncAfter)??0,
      syncIssue:!!(newer?manual?.syncIssue:p?.steamSyncIssue),
    });
  }
  if(profile?.steam)await profiles.updateOne({_id:userId,"steam.steamId":profile.steam.steamId,
    "steam.updated":profile.steam.updated,steamLibraryHidden:profile.steamLibraryHidden??{$exists:false}},
    {$unset:{steam:"",steamLibrary:"",steamLibraryHidden:"",steamSyncAfter:"",steamSyncIssue:""}});
  if(old)await Library.deleteOne({_id:old._id,userId,source:"steam",steamId:old.steamId,updatedAt:old.updatedAt});
  return readRows(userId);
}

export function revisionScope(userId:string,row:Pick<Row,"_id"|"revision">){
  return {userId,_id:row._id,revision:row.revision||{$in:[0,null]}};
}

export async function syncSteam(userId:string,row:Row,manual=false){
  const id=row.steamId!;
  return singleFlight("steam:"+userId+":"+id, async()=>{
    const key=process.env.STEAM_WEB_API_KEY?.trim();
    if(!key)throw new Error("Steam is unavailable");
    const now=Date.now();
    const lease=now+30000;
    const scope=revisionScope(userId,row);
    const lock=await Library.updateOne({...scope,$and:[
      {$or:[{retryUntil:{$exists:false}},{retryUntil:{$lte:now}}]},
      ...(manual?[]:[{$or:[{syncAfter:{$exists:false}},{syncAfter:{$lte:now}}]}]),
    ]},{$set:{retryUntil:lease}},{timestamps:false});
    if(!lock.matchedCount)return null;
    try{
      const result=await importSteamProfile(id,key,AbortSignal.timeout(manual?12000:6000));
      if(result.steam.steamId!==id)throw new SteamProfileHidden();
      const saved=await Library.updateOne({...scope,retryUntil:lease},{$set:{
        steam:result.steam,games:row.libraryOff?[]:result.games,snapshotAt:new Date(result.steam.updated),
        syncAfter:now+STEAM_SYNC_INTERVAL,syncIssue:false,
      },$unset:{retryUntil:""}});
      return saved.matchedCount?result:null;
    }catch(error){
      await Library.updateOne({...scope,retryUntil:lease},{$set:{syncAfter:now+RETRY_DELAY,syncIssue:true},$unset:{retryUntil:""}},{timestamps:false});
      throw error;
    }
  });
}

export async function linkSteam(userId:string,input:string){
  const key=process.env.STEAM_WEB_API_KEY?.trim();
  if(!key)throw new Error("Steam is unavailable");
  const parsed=steamIdentity(input);
  if(!parsed)throw new SteamProfileHidden();
  const id=parsed.steamId||await singleFlight("resolve:"+userId+":"+input,async()=>{
    const url=new URL("https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/");
    url.search=new URLSearchParams({key,vanityurl:parsed.vanity!}).toString();
    const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(6000),redirect:"error"});
    if(!response.ok)throw new Error("Steam is unavailable");
    const found=(await response.json())?.response?.steamid;
    if(typeof found!=="string"||!/^7656119\d{10}$/.test(found))throw new SteamProfileHidden();
    return found;
  });
  const source=accountSource("steam",id);
  return singleFlight("link:"+userId+":"+id,async()=>{
    const previous=(await storeRows(userId)).find(r=>r.source===source);
    if(previous?.steam&&Number(previous.syncAfter)>Date.now())return previous.steam;
    // Repeating a lookup cannot change a hidden library's permissions.
    if(previous?.libraryOff)return previous.steam??null;
    if(!previous)await seed(userId,source,{steamId:id,label:"steam",games:[],selectedAt:Date.now(),syncAfter:Date.now()+30000});
    const row=previous??await Library.findOne({userId,source}).lean<Row>();
    if(!row)return null;
    try{
      const result=await syncSteam(userId,row,true);
      return result?.steam??null;
    }catch(error){
      if(!previous)await Library.deleteOne({...revisionScope(userId,row),steam:{$exists:false},syncIssue:true});
      throw error;
    }
  });
}

export async function storeSnapshot(userId:string,refresh=true){
  let rows=await storeRows(userId);
  const due=rows.filter(row=>row.steamId&&!row.libraryOff&&Number(row.syncAfter??0)<=Date.now()).slice(0,3);
  let failed=false;
  if(refresh&&due.length){
    const results=await Promise.allSettled(due.map(row=>syncSteam(userId,row)));
    failed=results.some(r=>r.status==="rejected");
    rows=await readRows(userId);
  }
  const libraries:Source[]=[];
  const accounts=rows.map(row=>{
    const id=String(row._id);
    const source=row.label||row.source;
    const updatedAt=row.snapshotAt||row.updatedAt;
    if(!row.libraryOff&&row.games.length)libraries.push({source,connectionId:id,games:row.games,updatedAt});
    return {id,source,hint:row.accountRef?.slice(-6),auto:!!row.syncDevice,steamId:row.steamId,library:!row.libraryOff,achievements:!!row.achievements,
      count:row.games.length,updatedAt,issue:!!row.syncIssue,revision:row.revision??0};
  });
  const linkedProgress=rows.flatMap(r=>r.achievements&&r.progressSummary?[{connectionId:String(r._id),...r.progressSummary}]:[]);
  return {libraries,accounts,linkedProgress,warning:failed||rows.some(r=>r.syncIssue&&!r.libraryOff)?warning:undefined,
    steam:rows.find(r=>r.steam)?.steam??null};
}
export async function ownedSources(userId:string,refresh=true){
  const {libraries,accounts,warning}=await storeSnapshot(userId,refresh);
  await attachCatalogMatches(libraries);
  return {libraries,accounts,warning};
}
export function storeCounts(libraries:Source[]){
  const counts=new Map<string,Set<string>>();
  for(const {games} of libraries)for(const game of games){
    const key=ownedStoreKey(game.store);
    if(!counts.has(key))counts.set(key,new Set());
    counts.get(key)!.add(game.id);
  }
  return [...counts].map(([store,ids])=>({store,count:ids.size})).sort((a,b)=>b.count-a.count);
}

export type AccountChange = "disconnect"|"refresh"|"select"|"library"|"achievements"|"stopSync";
export async function changeConnection(userId:string,id:string,revision:number,action:AccountChange,enabled?:boolean){
  const row=(await storeRows(userId)).find(item=>String(item._id)===id);
  if(!row||(row.revision??0)!==revision)return false;
  const scope=revisionScope(userId,row);
  if(action==="disconnect"){
    if(!(await Library.deleteOne(scope)).deletedCount)return false;
    await mongoose.connection.collection("storeinstalljobs").deleteMany({userId,connectionId:id});
    await mongoose.connection.collection("storeawardcache").deleteMany({userId,connectionId:id});
    return true;
  }
  if(action==="stopSync"){
    const stopped=await Library.updateOne(scope,{$unset:{syncDevice:""},$inc:{revision:1}},{timestamps:false});
    return !!stopped.matchedCount;
  }
  if(action==="refresh")return !!row.steamId && !!await syncSteam(userId,row,true);
  if(action==="select"&&!row.steamId)return false;
  if(action==="achievements"&&!row.steamId&&(enabled||row.label!=="galaxy"))return false;
  if((action==="library"||action==="achievements")&&typeof enabled!=="boolean")return false;
  const patch=action==="library"?{libraryOff:!enabled,...(enabled&&row.steamId?{syncAfter:0}:{})}
    :action==="achievements"?{achievements:enabled}:{selectedAt:Date.now()};
  const result=await Library.updateOne(scope,{$set:patch,$inc:{revision:1},$unset:{retryUntil:"",...(action==="achievements"&&!enabled?{progress:"",progressSummary:""}:{})}},{timestamps:false});
  if(!result.matchedCount)return false;
  await mongoose.connection.collection("storeinstalljobs").deleteMany({userId,connectionId:id,state:"queued"});
  if(row.steamId)await mongoose.connection.collection("storeawardcache").deleteMany({userId,connectionId:id});
  return true;
}
