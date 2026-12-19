import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { userFromLauncherBearer } from "@/lib/library";
import dbConnect from "@/lib/db";
import { checkRateLimit } from "@/lib/discussion/rateLimit";

const request = z.object({
  steamId:z.string().regex(/^\d{17}$/).refine(v=>/^\d{17}$/.test(v) && v>"76561197960265728" && v<="76561202255233023"),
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
  const userId=req.headers.has("authorization")
    ? (await userFromLauncherBearer(req))?._id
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
  const url=new URL("https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/");
  url.search=new URLSearchParams({key,appid:input.data.appId,steamid:input.data.steamId,l:"english"}).toString();
  try {
    const res=await fetch(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
    const stats=res.ok?(await res.json())?.playerstats:null;
    if(stats?.success!==true||!Array.isArray(stats.achievements)||
       (stats.steamID && String(stats.steamID)!==input.data.steamId))
      return reply({error:"Steam has no visible achievements for this game and profile. Check Game details privacy."},422);
    const awards=z.array(entry).max(20000).parse(stats.achievements).map(a=>({
      name:a.name||a.apiname, earned:a.achieved===1, time:a.achieved?a.unlocktime||0:0,
    }));
    return reply({awards});
  } catch {
    return reply({error:"Steam did not return progress. Try again later."},502);
  }
}
