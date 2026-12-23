import { z } from "zod";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { profileSettings, readGamingProfile } from "@/lib/gameActivity/readProfile";
import { importSteamProfile, steamIdentity, SteamProfileHidden } from "@/lib/gameActivity/steamProfile";
import OwnedStoreLibrary from "@/lib/models/OwnedStoreLibrary";
import { STEAM_SYNC_INTERVAL } from "@/lib/library/ownedSources";
import { ownedStoreKey } from "@/lib/ownedStoreGames";
import mongoose from "mongoose";
import { importProgress, platformProgress, platformGameId } from "@/lib/gameActivity/platformAchievements";
import { readLimited, sameSiteChange } from "@/lib/profileUpload";

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store",Vary:"Cookie, Authorization"}});
const message=(error:string,status:number)=>reply({error},status);

async function stores(userId:string, linked:{id:string}[] = []) {
  const rows=await OwnedStoreLibrary.aggregate<{_id:string; ids:string[]}>([
    {$match:{userId:new mongoose.Types.ObjectId(userId)}}, {$unwind:"$games"},
    {$group:{_id:"$games.store",ids:{$addToSet:"$games.id"}}},
  ]);
  const counts=new Map<string,Set<string>>();
  for(const row of rows){
    if(!row._id)continue;
    const store=ownedStoreKey(row._id);
    const games=counts.get(store) ?? new Set<string>();
    for(const id of row.ids)if(id)games.add(id);
    counts.set(store,games);
  }
  if(linked.length){
    const ids=counts.get("steam") ?? new Set<string>();
    for(const game of linked) ids.add(game.id);
    counts.set("steam",ids);
  }
  return Array.from(counts,([store,ids])=>({store,count:ids.size})).sort((a,b)=>b.count-a.count);
}

export async function GET(req:Request) {
  const userId=await getFriendsUserId(req);
  if(!userId)return message("Sign in to see your stats.",401);
  const offset=Number(new URL(req.url).searchParams.get("offset") || 0);
  if(!Number.isInteger(offset)||Math.abs(offset)>840)return message("Invalid time zone.",400);
  const table=await profileSettings();
  const [stats,settings]=await Promise.all([
    readGamingProfile(userId,offset),table.findOne({_id:userId},{projection:{sharing:1,steam:1,platformSummary:1,'steamLibrary.id':1}})
  ]);
  const imports=await stores(userId,settings?.steamLibrary);
  return reply({stats,imports,sharing:settings?.sharing ?? "private",steam:settings?.steam ?? null,platformSummary:settings?.platformSummary ?? null});
}

const change=z.discriminatedUnion("action",[
  importProgress,
  z.object({action:z.literal("clearAchievements")}).strict(),
  z.object({action:z.literal("platformGame"),id:platformGameId}).strict(),
  z.object({action:z.literal("sharing"),sharing:z.enum(["friends","private"])}).strict(),
  z.object({action:z.literal("steam"),profile:z.string().trim().min(1).max(256)}).strict(),
  z.object({action:z.literal("refreshSteam")}).strict(),
  z.object({action:z.literal("disconnectSteam")}).strict(),
]);

export async function POST(req:Request) {
  // Browsers compare the actual page and target before the reverse proxy
  // rewrites the host. Native launcher requests have neither browser header.
  if(!sameSiteChange(req)) return message("Invalid origin.",403);
  if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return message("Expected JSON.",415);
  const userId=await getFriendsUserId(req);
  if(!userId)return message("Sign in to manage your stats.",401);
  const raw=await readLimited(req,4_000_000);
  if(!raw)return message("Achievement files must be under 4 MB.",413);
  let payload;
  try { payload=JSON.parse(raw.toString("utf8")); } catch { return message("Invalid JSON.",400); }
  const parsed=change.safeParse(payload);
  if(!parsed.success)return message(payload?.action==="importAchievements"?"Choose a valid PlayBound achievements export.":"Check your profile link.",400);
  const input=parsed.data;
  const table=await profileSettings();
  if(input.action==="importAchievements"){
    if(!(await checkRateLimit("profile-awards:"+userId,{max:12,windowMs:3600000})).ok)return message("Try again later.",429);
    if(input.games.some(g=>input.source==="heroic-gog" ? g.store!=="GOG" || !g.id.startsWith("gog:") : g.id.startsWith("gog:")))
      return message("Check the platform in your export.",400);
    const current=await table.findOne({_id:userId},{projection:{platformGames:1,"platformSummary.updated":1}});
    const incoming=platformProgress(input.games);
    if(!incoming)return message("Remove duplicate games or reduce the export to 100,000 achievements.",400);
    // Refresh only the stores in this export. Heroic and Playnite can be used together.
    const stores=new Set(incoming.games.map(g=>g.store));
    const retained=current?.platformGames?.filter(g=>!stores.has(g.store)) ?? [];
    const progress=platformProgress([...retained,...incoming.games]);
    if(!progress || progress.games.length>10000 || Buffer.byteLength(JSON.stringify(progress.games))>4_000_000)
      return message("Combined imports are too large or contain duplicate games. Remove the previous import first.",400);
    const previous=current?.platformSummary?.updated;
    progress.summary.updated=Math.max(Date.now(),(previous ?? 0)+1);
    const saved=await table.updateOne({_id:userId,"platformSummary.updated":previous ?? {$exists:false}},
      {$set:{platformGames:progress.games,platformSummary:progress.summary}},{upsert:!current})
      .catch(err=>{if(err.code!==11000)throw err;return null});
    if(!saved?.matchedCount && !saved?.upsertedCount)return message("Your import changed. Refresh and try again.",409);
    return reply({platformSummary:progress.summary});
  }
  if(input.action==="clearAchievements"){
    await table.updateOne({_id:userId},{$unset:{platformGames:"",platformSummary:""}});
    return reply({platformSummary:null});
  }
  if(input.action==="platformGame"){
    const saved=await table.findOne({_id:userId},{projection:{platformGames:{$elemMatch:{id:input.id}}}});
    const game=saved?.platformGames?.[0];
    return game ? reply({game}) : message("Refresh your profile to see the latest import.",404);
  }
  if(input.action==="sharing"){
    await table.updateOne({_id:userId},{$set:{sharing:input.sharing}},{upsert:true});
    return reply({sharing:input.sharing});
  }
  if(input.action==="disconnectSteam"){
    await table.updateOne({_id:userId},{$unset:{steam:"",steamLibrary:"",steamSyncAfter:"",steamSyncIssue:"",steamLibraryHidden:""}});
    return reply({steam:null});
  }
  const profile=input.action==="steam" ? input.profile : (await table.findOne({_id:userId},{projection:{"steam.steamId":1}}))?.steam?.steamId;
  if(!profile || !steamIdentity(profile))return message("Paste a Steam Community profile link or SteamID64.",400);
  const key=process.env.STEAM_WEB_API_KEY?.trim();
  if(!key)return message("Steam import is unavailable right now.",503);
  if(!(await checkRateLimit("profile-steam:"+userId,{max:10,windowMs:3600000})).ok)return message("Try again later.",429);
  try {
    const {steam,games}=await importSteamProfile(profile,key);
    const fields={steam,steamLibrary:games,steamSyncAfter:steam.updated+STEAM_SYNC_INTERVAL,steamSyncIssue:false};
    if(input.action==="refreshSteam"){
      const saved=await table.updateOne({_id:userId,"steam.steamId":profile,steamLibraryHidden:{$ne:true}},{$set:fields});
      if(!saved.matchedCount){
        const hidden=await table.updateOne({_id:userId,"steam.steamId":profile,steamLibraryHidden:true},{$set:{steam}});
        if(hidden.matchedCount)return reply({steam});
      }
      if(!saved.matchedCount)return message("This Steam profile was disconnected.",409);
    } else {
      await table.updateOne({_id:userId},{$set:{...fields,steamLibraryHidden:false}},{upsert:true});
    }
    return reply({steam});
  }catch(error){
    if(!(error instanceof SteamProfileHidden)){
      // Never log the request: its URL carries the API key.
      console.warn("[gaming-profile] Steam import failed: "+(error instanceof Error ? error.name : "unknown"));
      return message("Steam isn’t responding right now. Try again in a few minutes.",502);
    }
    return message("Steam returned no visible games. Check your link and Game details privacy, then try again.",422);
  }
}
