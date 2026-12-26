import { z } from "zod";
import dbConnect from "@/lib/db";
import { userFromLauncherBearer } from "@/lib/library";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { gameCircle, preferences } from "@/lib/recommendations/circle";
import { selectPicks } from "@/lib/recommendations/selection";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import { optionSupport } from "@/lib/dedicatedHosting/planner.js";
import { getGame } from "@/lib/catalog";
import { listEditionsForGame } from "@/lib/editions";
import { CHIP_LABELS, loadGameEnhancements } from "@/components/GameEnhancements";
import { instanceMemo } from "@/lib/instanceMemo";
type Ctx={params:Promise<{slug:string}>};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const key=z.string().regex(/^[a-z0-9_-]{1,150}$/i);
const change=z.union([
  z.object({area:z.object({lat:z.number().int().min(-90).max(90),lon:z.number().int().min(-180).max(180)}).nullable()}),
  z.object({playtime:z.boolean()}),
  z.object({hide:z.string().regex(/^[a-z0-9_:-]{1,300}$/i)}),
  z.object({reset:z.literal(true)}),
]);

async function launcherBenefits(slug:string,edition:string) {
  const game=await getGame(slug);
  if(!game)return [];
  const editions=(await listEditionsForGame(game)).filter(e=>e.status==="active" && e.visibility==="public");
  const target=editions.find(e=>e.slug===edition);
  if(edition && !target)return [];
  const benefits=await loadGameEnhancements(game,editions,target);
  return benefits.map(e=>({key:e.key, label:CHIP_LABELS[e.key], title:e.title, detail:e.detail, editions:e.editions, platforms:e.platforms}));
}

export async function GET(req:Request,ctx:Ctx){
  const {slug}=await ctx.params;
  const url=new URL(req.url);
  const edition=url.searchParams.get("edition")||"";
  if(!key.safeParse(slug).success||edition&&!key.safeParse(edition).success)return json({},400);
  if(url.searchParams.has("hosting")){
    const data=await instanceMemo("game-page-planner",60000,()=>plannerData());
    const offers=data.games.filter(g=>g.slug===slug && (!edition||g.edition===edition)).flatMap(g=>
      (["arena","forge","orbit"] as const).flatMap(plan=>{
        const support=optionSupport(data,g,plan);
        return support?[{plan,support,key:g.key,name:g.name||g.title,pilot:plan!=="arena"&&!data.software?.[plan]}]:[];
      }));
    return json({offers});
  }
  const id=await getFriendsUserId(req);
  const data=await gameCircle(id,slug,edition);
  if(url.searchParams.get("client")==="launcher"){
    const pool=data.pool.filter(g=>!g.platforms?.length||g.browserPlayable||g.platforms.some(p=>/windows|linux|mac|web/i.test(p)));
    const benefits=await launcherBenefits(slug,edition).catch(()=>[]);
    return json({...data,benefits,pool:selectPicks(pool,"similar",data.hidden)});
  }
  return json(data);
}

export async function PATCH(req:Request){
  const sameOrigin=req.headers.get("origin")===new URL(req.url).origin;
  // Never authenticate a cross-origin preferences write with a session cookie.
  const id=sameOrigin ? await getFriendsUserId(req)
    : (await userFromLauncherBearer(req,{launcherOnly:true}))?._id?.toString();
  if(!sameOrigin&&!id)return json({},403);
  if(!id)return json({},401);
  const data=change.safeParse(await req.json().catch(()=>null));
  if(!data.success)return json({},400);
  const value=data.data;
  await dbConnect();
  if("area" in value && value.area && !(await checkRateLimit("recruits-area:"+id,{max:3,windowMs:86400000})).ok)return json({error:"Try a new area tomorrow."},429);
  const store=preferences();
  if("hide" in value)await store.updateOne({_id:id},{$addToSet:{hidden:value.hide}},{upsert:true});
  else if("reset" in value)await store.updateOne({_id:id},{$unset:{hidden:1}});
  else if("area" in value&&!value.area)await store.updateOne({_id:id},{$unset:{area:1}});
  else await store.updateOne({_id:id},{$set:"area" in value?{area:value.area!}:{playtime:value.playtime}},{upsert:true});
  return json({ok:true});
}
