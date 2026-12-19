import {getServerSession} from "next-auth/next";
import {authOptions} from "@/lib/auth";
import dbConnect from "@/lib/db";
import {userFromLauncherBearer} from "@/lib/library";
import {checkRateLimit} from "@/lib/discussion/rateLimit";
import {z} from "zod";

const username=z.string().trim().regex(/^[A-Za-z0-9_-]{1,32}$/);
const game=z.object({GameID:z.number().int().positive(),Title:z.string().max(512),ConsoleName:z.string().max(128),
  NumAwarded:z.number().int().nonnegative(),NumAwardedHardcore:z.number().int().nonnegative(),MaxPossible:z.number().int().nonnegative()});
const schema=z.discriminatedUnion("action",[
  z.object({action:z.literal("link"),user:username}).strict(),
  z.object({action:z.literal("refresh")}).strict(),
  z.object({action:z.literal("unlink")}).strict(),
  z.object({action:z.literal("select"),slug:z.string().regex(/^[a-z0-9][a-z0-9-]{0,155}$/),id:z.number().int().positive()}).strict(),
]);
type Profile={_id:string;user:string;ulid:string;updated:number;points:number;total:number;games:z.infer<typeof game>[];matches:Record<string,number>};
const reply=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(req:Request){
  const account=req.headers.has("authorization")?(await userFromLauncherBearer(req))?._id:(await getServerSession(authOptions))?.user?.id;
  if(!account)return reply({error:"Sign in to PlayBound to link a public profile."},401);
  const id=String(account);
  const db=await dbConnect();
  const profiles=db.connection.collection<Profile>("retroachievementprofiles");
  const old=await profiles.findOne({_id:id});
  const show=(p:Profile|null,stale=false)=>reply(p?{user:p.user,updated:p.updated,points:p.points,total:p.total,games:p.games,matches:p.matches,stale}:{user:null});
  let action:z.infer<typeof schema>={action:"refresh"};
  if(req.method==="POST"){
    if(req.headers.get("origin") && !req.headers.has("authorization") && req.headers.get("origin")!==new URL(req.url).origin)return reply({error:"Invalid origin"},403);
    if(!req.headers.get("content-type")?.startsWith("application/json")||Number(req.headers.get("content-length"))>512)return reply({error:"Invalid request"},400);
    const parsed=schema.safeParse(await req.json().catch(()=>null));
    if(!parsed.success)return reply({error:"Enter a valid RetroAchievements username."},400);
    action=parsed.data;
    if(action.action==="unlink"){await profiles.deleteOne({_id:id});return show(null);}
    if(action.action==="select"){
      const {slug,id:gameId}=action;
      if(!old?.games.some(g=>g.GameID===gameId))return reply({error:"Choose a game from your profile."},400);
      await profiles.updateOne({_id:id,ulid:old.ulid},{$set:{["matches."+slug]:gameId}});
      return show(await profiles.findOne({_id:id}));
    }
  }else if(!old||Date.now()-old.updated<900000)return show(old);
  const target=action.action==="link"?action.user:old?.ulid;
  if(!target)return show(null);
  const key=process.env.RETROACHIEVEMENTS_API_KEY?.trim();
  if(!key)return old&&action.action==="refresh"?show(old,true):reply({error:"RetroAchievements is not configured on this server."},503);
  if(!(await checkRateLimit("ra-link:"+id,{max:5,windowMs:60000})).ok)
    return req.method==="GET"?show(old,true):reply({error:"Please wait a minute before refreshing."},429);
  const signal=AbortSignal.timeout(15000);
  async function read(api:string,params:Record<string,string>){
    const url=new URL("https://retroachievements.org/API/API_"+api+".php");
    url.search=new URLSearchParams({y:key!,...params}).toString();
    const res=await fetch(url,{cache:"no-store",signal,redirect:"error"});
    if(!res.ok)throw Error("RA unavailable");
    return res.json();
  }
  try{
    const profile=z.object({User:username,ULID:z.string().regex(/^[0-9A-Z]{26}$/),TotalPoints:z.number()}).parse(await read("GetUserProfile",{u:target}));
    if(action.action==="link"&&profile.User.toLowerCase()!==target.toLowerCase() || action.action==="refresh"&&profile.ULID!==target)throw Error("Wrong user");
    const games:Profile["games"]=[];
    let total=0;
    do{
      const page=z.object({Total:z.number().int().nonnegative(),Results:z.array(game).max(500)}).parse(
        await read("GetUserCompletionProgress",{u:profile.ULID,c:"500",o:String(games.length)}));
      total=page.Total;
      if(!page.Results.length&&games.length<total)throw Error("Incomplete response");
      games.push(...page.Results);
    }while(games.length<total&&games.length<10000);
    const fields={user:profile.User,ulid:profile.ULID,updated:Date.now(),points:profile.TotalPoints,total,games};
    if(action.action==="link")await profiles.updateOne({_id:id},{$set:{...fields,matches:old?.ulid===profile.ULID?old.matches:{}}},{upsert:true});
    else await profiles.updateOne({_id:id,ulid:target,updated:old!.updated},{$set:fields});
    return show(await profiles.findOne({_id:id}));
  }catch{
    return old&&action.action==="refresh"?show(old,true):reply({error:"Could not load that public profile. Check the username and try again."},422);
  }
}
export const GET=handle;
export const POST=handle;
