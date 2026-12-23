import {z} from "zod";
import {getFriendsUserId} from "@/lib/friendsAuth";
import {profileRecaps} from "@/lib/events/recapJobs.server";
import dbConnect from "@/lib/db";
import Friend from "@/lib/models/Friend";
import User from "@/lib/models/User";

const clip=z.string().regex(/^[0-9a-f]{64}$/);
const profile=z.string().trim().min(1).max(100).optional();
const request=z.union([
  z.object({action:z.literal("list"),profile}).strict(),
  z.object({action:z.literal("watch"),profile,clip}).strict(),
  z.object({action:z.enum(["share","hide"]),clip}).strict(),
]);
function reply(data:unknown,status=200){
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
  if(req.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return reply({},415);
  const result=request.safeParse(await req.json().catch(()=>null));
  if(!result.success)return reply({},400);
  const input=result.data;
  const viewer=await getFriendsUserId(req);
  let owner=viewer;
  if("profile" in input && input.profile){
    await dbConnect();
    const user=await User.findOne({username:input.profile,disabled:{$ne:true}}).select("preferences").lean();
    if(!user || user.preferences?.appearOffline || user.preferences?.hideActivityFromFriends)return reply({clips:[]});
    owner=String(user._id);
    if(viewer && viewer!==owner && await Friend.exists({status:"blocked",$or:[
      {requesterId:viewer,recipientId:owner},{requesterId:owner,recipientId:viewer}
    ]}))return reply({clips:[]});
  }
  if(!owner)return reply({},401);
  return reply(await profileRecaps(owner,viewer,input));
}
