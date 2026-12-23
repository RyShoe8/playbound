import {getServerSession} from "next-auth/next";
import {z} from "zod";
import {authOptions} from "@/lib/auth";
import {userFromLauncherBearer} from "@/lib/library";
import {checkRateLimit} from "@/lib/discussion/rateLimit";
import {sameSiteChange,readLimited} from "@/lib/profileUpload";
import dbConnect from "@/lib/db";
import {targets,register,forget,enqueue,cancel,poll,acknowledge,credentialId} from "@/lib/library/storeDevices";

const id=z.string().uuid();
const inventory=z.array(z.string().regex(/^[\w.-]{1,200}$/)).max(10000);
const input=z.discriminatedUnion("action",[
  z.object({action:z.literal("enroll"),name:z.string().trim().min(1).max(100),installed:inventory}).strict(),
  z.object({action:z.literal("disable"),device:id}).strict(),
  z.object({action:z.literal("queue"),device:id,product:z.string().max(180)}).strict(),
  z.object({action:z.literal("cancel"),jobId:id}).strict(),
  z.object({action:z.literal("poll"),device:id,installed:inventory.optional()}).strict(),
  z.object({action:z.literal("ack"),device:id,jobId:id,opened:z.boolean()}).strict(),
]);
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function owner(req:Request){
  const auth=req.headers.get("authorization");
  const userId=auth?(await userFromLauncherBearer(req,{launcherOnly:true}))?._id:(await getServerSession(authOptions))?.user?.id;
  if(userId)await dbConnect();
  return userId?String(userId):null;
}
export async function GET(req:Request){
  const user=await owner(req);
  return user?reply(await targets(user)):reply({error:"Sign in first."},401);
}
export async function POST(req:Request){
  if(!sameSiteChange(req)||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Invalid request."},403);
  const user=await owner(req);
  if(!user)return reply({error:"Sign in first."},401);
  const raw=await readLimited(req,2200000);
  const parsed=input.safeParse(await Promise.resolve().then(()=>JSON.parse(raw?.toString("utf8")||"null")).catch(()=>null));
  if(!parsed.success)return reply({error:"Invalid device request."},400);
  const data=parsed.data;
  if(data.action==="disable")return reply(await forget(user,data.device));
  if(data.action==="cancel")return reply(await cancel(user,data.jobId));
  if(data.action==="queue"){
    if(!(await checkRateLimit("install-queue:"+user,{max:20,windowMs:60000})).ok)return reply({error:"Please wait a minute."},429);
    return reply(await enqueue(user,data.device,data.product));
  }
  const token=req.headers.get("authorization");
  if(!token)return reply({error:"Use the PlayBound launcher on this computer."},403);
  const credential=credentialId(token);
  if(data.action==="enroll")return reply(await register(user,credential,data.name,data.installed));
  if(data.action==="poll")return reply(await poll(user,credential,data.device,data.installed));
  return reply(await acknowledge(user,credential,data.device,data.jobId,data.opened));
}
