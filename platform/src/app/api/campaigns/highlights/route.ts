import {z} from "zod";
import {getFriendsUserId} from "@/lib/friendsAuth";
import {playerRecap} from "@/lib/events/recapJobs.server";

const request=z.object({id:z.string().regex(/^[a-f0-9]{24}$/),index:z.number().int().min(0).max(4),
  action:z.enum(["status","watch","remove"])}).strict();
export async function POST(req:Request){
  const user=await getFriendsUserId(req);
  if(!user)return new Response(null,{status:401});
  if(!req.headers.get("content-type")?.includes("application/json"))return new Response(null,{status:415});
  const input=request.safeParse(await req.json().catch(()=>null));
  if(!input.success)return new Response(null,{status:400});
  const {id,index,action}=input.data;
  return Response.json(await playerRecap(id,user,index,action),{headers:{"Cache-Control":"private, no-store"}});
}
