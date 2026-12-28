import { experienceRollout } from "@/lib/experienceRollout";
import Library from "@/lib/models/OwnedStoreLibrary";
import type {PlatformGame} from "@/lib/gameActivity/platformAchievements";
import { z } from "zod";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { profileSettings, readGamingProfile } from "@/lib/gameActivity/readProfile";
import { profileAudience, profileAudiences } from "@/lib/gameActivity/profile";
import { steamIdentity, SteamProfileHidden } from "@/lib/gameActivity/steamProfile";
import { storeSnapshot, storeRows, storeCounts, changeConnection, linkSteam, syncSteam } from "@/lib/library/ownedSources";
import { importProgress, platformProgress, platformGameId } from "@/lib/gameActivity/platformAchievements";
import { readLimited, sameSiteChange } from "@/lib/profileUpload";

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store",Vary:"Cookie, Authorization"}});
const message=(error:string,status:number)=>reply({error},status);

export async function GET(req:Request) {
  const userId=await getFriendsUserId(req, { launcherOnly: true });
  if(!userId)return message("Sign in to see your stats.",401);
  const offset=Number(new URL(req.url).searchParams.get("offset") || 0);
  if(!Number.isInteger(offset)||Math.abs(offset)>840)return message("Invalid time zone.",400);
  const table=await profileSettings();
  const [stats,settings,snapshot]=await Promise.all([
    readGamingProfile(userId,offset,undefined,experienceRollout().sessionSummary),table.findOne({_id:userId},{projection:{sharing:1,platformSummary:1}}),storeSnapshot(userId)
  ]);
  const imports=storeCounts(snapshot.libraries);
  return reply({stats,imports,sharing:profileAudience(settings?.sharing),steam:snapshot.steam,accounts:snapshot.accounts,linkedProgress:snapshot.linkedProgress,platformSummary:settings?.platformSummary ?? null});
}

const change=z.discriminatedUnion("action",[
  importProgress,
  z.object({action:z.literal("connection"),id:z.string().regex(/^[a-f0-9]{24}$/),revision:z.number().int().nonnegative(),
    operation:z.enum(["refresh","select","disconnect","library","achievements","stopSync"]),enabled:z.boolean().optional()}).strict(),
  z.object({action:z.literal("clearAchievements")}).strict(),
  z.object({action:z.literal("platformGame"),id:platformGameId,connectionId:z.string().regex(/^[a-f0-9]{24}$/).optional()}).strict(),
  z.object({action:z.literal("sharing"),sharing:z.enum(profileAudiences)}).strict(),
  z.object({action:z.literal("steam"),profile:z.string().trim().min(1).max(256)}).strict(),
  z.object({action:z.literal("refreshSteam")}).strict(),
  z.object({action:z.literal("disconnectSteam")}).strict(),
]);

export async function POST(req:Request) {
  // Browsers compare the actual page and target before the reverse proxy
  // rewrites the host. Native launcher requests have neither browser header.
  if(!sameSiteChange(req)) return message("Invalid origin.",403);
  if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return message("Expected JSON.",415);
  const userId=await getFriendsUserId(req, { launcherOnly: true });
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
    // A partial export only updates its own game IDs. Keep unrelated games and sources.
    const keys=new Set(incoming.games.map(g=>g.id));
    const retained=current?.platformGames?.filter(g=>!keys.has(g.id)) ?? [];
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
    if(input.connectionId){
      const row=await Library.findOne({userId,_id:input.connectionId,achievements:true},{"progress":{$elemMatch:{id:input.id}}}).lean<{progress?:PlatformGame[]}>();
      const game=row?.progress?.[0];
      return game?reply({game}):message("Refresh your account to see the latest progress.",404);
    }
    const saved=await table.findOne({_id:userId},{projection:{platformGames:{$elemMatch:{id:input.id}}}});
    const game=saved?.platformGames?.[0];
    return game ? reply({game}) : message("Refresh your profile to see the latest import.",404);
  }
  if(input.action==="sharing"){
    await table.updateOne({_id:userId},{$set:{sharing:input.sharing}},{upsert:true});
    return reply({sharing:input.sharing});
  }
  if(!(await checkRateLimit("profile-steam:"+userId,{max:30,windowMs:3600000})).ok)return message("Please wait before trying again.",429);
  try {
    if(input.action==="connection"){
      const ok=await changeConnection(userId,input.id,input.revision,input.operation,input.enabled);
      return ok?reply({ok:true}):message("Your connection changed. Refresh to see its current status.",409);
    }
    if(input.action==="steam"){
      if(!steamIdentity(input.profile))return message("Paste a Steam Community profile link or SteamID64.",400);
      const steam=await linkSteam(userId,input.profile);
      return steam?reply({steam}):message("Steam sync in progress. Refresh in a moment.",409);
    }
    const row=(await storeRows(userId)).find(r=>r.steamId);
    if(input.action==="disconnectSteam"){
      if(row)await changeConnection(userId,String(row._id),row.revision??0,"disconnect");
      return reply({steam:null});
    }
    if(!row)return message("Connect Steam first.",400);
    const result=await syncSteam(userId,row,true);
    return result?reply({steam:result.steam}):message("Refresh in progress.",409);
  }catch(error){
    return error instanceof SteamProfileHidden?message("Steam returned no visible games. Check your profile link and Game details privacy.",422)
      :message("Steam isn’t responding right now. Try again in a few minutes.",502);
  }
}
