import {z} from "zod";
import dbConnect from "@/lib/db";
import User from "@/lib/models/User";
import {getFriendsUserId} from "@/lib/friendsAuth";

const key=z.string().min(1).max(512);
const accessory=z.object({
  key, name:z.string().trim().min(1).max(220), kind:z.enum(["Controller","Flight stick","Phone"]),
}).strict();
const change=z.discriminatedUnion("action",[
  z.object({action:z.literal("link"),device:accessory}),
  z.object({action:z.literal("unlink"),key}),
]);
const reply=(devices:unknown)=>Response.json({devices},{headers:{"Cache-Control":"private, no-store"}});
async function list(userId:string){
  const account=await User.findById(userId).select("linkedAccessories").lean();
  return reply(account?.linkedAccessories || []);
}
export async function GET(request:Request){
  const owner=await getFriendsUserId(request);
  if(!owner)return new Response(null,{status:401});
  await dbConnect();
  return list(owner);
}
export async function POST(request:Request){
  const owner=await getFriendsUserId(request);
  if(!owner)return new Response(null,{status:401});
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return new Response(null,{status:415});
  const parsed=change.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  await dbConnect();
  const data=parsed.data;
  if(data.action==="unlink"){
    await User.updateOne({_id:owner},{$pull:{linkedAccessories:{key:data.key}}});
  }else{
    // Concurrent connection events must never create a duplicate or replace a sibling link.
    const result=await User.updateOne({_id:owner,"linkedAccessories.key":{$ne:data.device.key},"linkedAccessories.63":{$exists:false}},
      {$push:{linkedAccessories:data.device}});
    if(!result.matchedCount && !await User.exists({_id:owner,"linkedAccessories.key":data.device.key})){
      return Response.json({error:"Unlink an unused device first."},{status:409});
    }
  }
  return list(owner);
}
