import mongoose from "mongoose";
import Library from "@/lib/models/OwnedStoreLibrary";
import { singleFlight, revisionScope } from "@/lib/library/ownedSources";
import { sameSiteChange } from "@/lib/profileUpload";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { userFromLauncherBearer } from "@/lib/library";
import dbConnect from "@/lib/db";
import { checkRateLimit } from "@/lib/discussion/rateLimit";

const request = z.object({
  steamId:z.string().regex(/^\d{17}$/).refine(v=>/^\d{17}$/.test(v) && v>"76561197960265728" && v<="76561202255233023").optional(),
  afterPlay:z.boolean().optional(),
  appId:z.string().regex(/^[1-9]\d{0,9}$/).refine(v=>Number(v)<=4294967295),
}).strict();
const entry = z.object({
  apiname:z.string().max(512), name:z.string().max(512).optional(),
  achieved:z.union([z.literal(1),z.literal(0)]), unlocktime:z.number().int().nonnegative().optional(),
});
function reply(data:object,status=200) {
  return NextResponse.json(data,{status, headers:{"Cache-Control":"private, no-store"}});
}

// Read-only public progress. Neither proof of ownership nor a source of PlayBound awards.
export async function POST(req:Request) {
  if(!sameSiteChange(req))return reply({error:"Invalid origin."},403);
  const userId=req.headers.has("authorization")
    ? (await userFromLauncherBearer(req,{launcherOnly:true}))?._id
    : (await getServerSession(authOptions))?.user?.id;
  if(!userId)return reply({error:"Sign in to PlayBound first."},401);
  if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Expected JSON."},415);
  if(Number(req.headers.get("content-length"))>512)return reply({error:"Request too large."},413);
  const input=request.safeParse(await req.json().catch(()=>null));
  if(!input.success)return reply({error:"Check your SteamID64 and game."},400);
  const key=process.env.STEAM_WEB_API_KEY?.trim();
  if(!key)return reply({error:"Steam progress is unavailable on this server."},503);
  await dbConnect();
  if(!(await checkRateLimit("steam-progress:"+userId,{max:60,windowMs:60000})).ok)
    return reply({error:"Please wait a minute before refreshing."},429);
  const {appId}=input.data;
  const owner=String(userId);
  // Explicit lookups from older builds stay ephemeral. Read the selected
  // profile using a small projection, never download its library for a badge.
  const linked=input.data.steamId?null:await Library.findOne({userId:owner,steamId:{$exists:true}})
    .sort({selectedAt:-1,_id:1}).select("steamId achievements revision").lean<{
      _id:mongoose.Types.ObjectId;steamId:string;achievements?:boolean;revision?:number;
    }>();
  const steamId=input.data.steamId || (linked?.achievements && linked.steamId);
  if(!steamId)return reply({error:"Turn on achievements for your Steam profile in Connected accounts."},409);
  const connectionId=String(linked?._id);
  const cache=()=>mongoose.connection.collection<{_id:string;connectionId:string;userId:string;appId:string;
    awards: {name:string;earned:boolean;time:number}[];updated:number;revision:number}>("storeawardcache");
  const revision=linked?.revision??0;
  const id=connectionId+":"+revision+":"+appId;
  const read=async()=>{
    if(linked){
      const hit=await cache().findOne({_id:id,userId:owner,updated:{$gt:Date.now()-(input.data.afterPlay?15000:15*60_000)}});
      if(hit)return {awards:hit.awards};
    }
    const url=new URL("https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/");
    url.search=new URLSearchParams({key,appid:appId,steamid:steamId,l:"english"}).toString();
    const res=await fetch(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
    if(!res.ok && res.status>=500)throw Error("Steam unavailable");
    const stats=res.ok?(await res.json())?.playerstats:null;
    if(stats?.success!==true||!Array.isArray(stats.achievements)||
       (stats.steamID && String(stats.steamID)!==steamId))return null;
    const awards=z.array(entry).max(20000).parse(stats.achievements).map(a=>({
      name:a.name||a.apiname, earned:a.achieved===1, time:a.achieved?a.unlocktime||0:0,
    }));
    if(linked){
      await cache().updateOne({_id:id},{$set:{userId:owner,connectionId,appId,revision,updated:Date.now(),awards}},{upsert:true});
      if(!await Library.exists({...revisionScope(owner,linked),achievements:true})){
        await cache().deleteOne({_id:id});
        return null;
      }
    }
    return {awards};
  };
  try{
    const result=await singleFlight("awards:"+owner+":"+id+":"+steamId,read);
    return result?reply(result):reply({error:"Steam has no visible achievements for this game and profile. Check Game details privacy."},422);
  }catch{
    return reply({error:"Steam did not return progress. Try again later."},502);
  }
}
