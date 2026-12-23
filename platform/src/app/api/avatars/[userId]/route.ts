import dbConnect from "@/lib/db";
import User from "@/lib/models/User";
import { picture } from "@/lib/avatar";

export async function GET(req:Request, {params}:{params:Promise<{userId:string}>}) {
  const {userId}=await params;
  const revision=new URL(req.url).searchParams.get("v");
  if(!/^[a-f0-9]{24}$/.test(userId) || !revision || !/^[a-f0-9-]{36}$/.test(revision))
    return new Response(null,{status:404});
  await dbConnect();
  const user=await User.findOne({_id:userId,disabled:{$ne:true},image:`/api/avatars/${userId}?v=${revision}`})
    .select("_id +avatarBytes");
  return user?.avatarBytes ? picture(user.avatarBytes) : new Response(null,{status:404});
}
