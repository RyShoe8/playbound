import { NextResponse } from "next/server";
import { z } from "zod";
import { userFromLauncherBearer } from "@/lib/library";
import dbConnect from "@/lib/db";
import { checkRateLimit } from "@/lib/discussion/rateLimit";

const input = z.object({
  user: z.string().trim().regex(/^[A-Za-z0-9_-]{1,32}$/),
  game: z.string().regex(/^[1-9]\d{0,8}$/),
}).strict();

function reply(data: object, status=200) {
  return NextResponse.json(data,{status, headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req: Request) {
  const account=await userFromLauncherBearer(req) || (!req.headers.has("authorization") ? await webAccount() : null);
  if(!account?._id)return reply({error:"Sign in to PlayBound first."},401);
  if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Expected JSON."},415);
  if(Number(req.headers.get("content-length"))>512)return reply({error:"Request too large."},413);
  const query=input.safeParse(await req.json().catch(()=>null));
  if(!query.success)return reply({error:"Enter your public username and the numeric RetroAchievements game ID."},400);
  const key=process.env.RETROACHIEVEMENTS_API_KEY?.trim();
  if(!key)return reply({error:"RetroAchievements is not configured on this server."},503);
  await dbConnect();
  if(!(await checkRateLimit("retro-progress:"+account._id,{max:12,windowMs:60000})).ok)
    return reply({error:"Please wait a minute before refreshing."},429);
  const url=new URL("https://retroachievements.org/API/API_GetGameInfoAndUserProgress.php");
  url.search=new URLSearchParams({y:key,g:query.data.game,u:query.data.user}).toString();
  try {
    const response=await fetch(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
    const data=response.ok?await response.json():null;
    if(!data?.Title || String(data.ID)!==query.data.game || !data.Achievements)
      return reply({error:"No progress available for this profile and game."},422);
    const awards=Object.values(data.Achievements).slice(0,5000).map(raw=>{
      const a=z.object({Title:z.string().max(512),DateEarned:z.string().nullish(),DateEarnedHardcore:z.string().nullish()}).parse(raw);
      return {name:a.Title,earned:Boolean(a.DateEarned||a.DateEarnedHardcore),hardcore:Boolean(a.DateEarnedHardcore)};
    });
    return reply({title:String(data.Title).slice(0,200),platform:String(data.ConsoleName||"").slice(0,100),awards});
  } catch {
    return reply({error:"Could not load RetroAchievements right now."},502);
  }
}

async function webAccount(){
  const [{getServerSession},{authOptions}]=await Promise.all([import("next-auth/next"),import("@/lib/auth")]);
  const id=(await getServerSession(authOptions))?.user?.id;
  return id?{_id:id}:null;
}
