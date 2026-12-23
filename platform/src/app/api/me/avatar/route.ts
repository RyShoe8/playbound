import { randomUUID } from "node:crypto";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import User from "@/lib/models/User";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { processAvatar } from "@/lib/avatar";
import { readLimited, sameSiteChange } from "@/lib/profileUpload";

const error=(error:string,status:number)=>Response.json({error},{status});

export async function POST(req:Request) {
  if(!sameSiteChange(req))return error("Invalid origin.",403);
  const id=(await getServerSession(authOptions))?.user?.id;
  if(!id)return error("Sign in to upload a picture.",401);
  await dbConnect();
  if(!await User.exists({_id:id,disabled:{$ne:true}}))return error("Account unavailable.",403);
  if(!(await checkRateLimit("avatar:"+id,{max:8,windowMs:3600000})).ok)return error("Too many uploads. Try again in an hour.",429);
  const raw=await readLimited(req,4_000_000);
  if(!raw)return error("Choose a picture under 4 MB.",413);
  const bytes=await processAvatar(raw,req.headers.get("content-type") || "");
  if(!bytes)return error("Choose a still JPEG, PNG or WebP, at least 64 pixels on each side and up to 16 megapixels.",422);
  const result=await User.updateOne({_id:id,disabled:{$ne:true}},{
    $set:{avatarCandidate:bytes,avatarRevision:randomUUID(),avatarSubmittedAt:new Date()},
    $unset:{avatarRejected:1},
  });
  if(!result.matchedCount)return error("Account unavailable.",403);
  return Response.json({status:"pending"},{status:202});
}

export async function DELETE(req:Request) {
  if(!sameSiteChange(req))return error("Invalid origin.",403);
  const id=(await getServerSession(authOptions))?.user?.id;
  if(!id)return error("Sign in first.",401);
  await dbConnect();
  const pendingOnly=new URL(req.url).searchParams.get("pending")==="1";
  await User.updateOne({_id:id},{
    $unset:{avatarCandidate:1,avatarSubmittedAt:1,avatarRevision:1,avatarRejected:1,
      ...(pendingOnly?{}:{image:1,avatarBytes:1})},
  });
  return Response.json({removed:true});
}
