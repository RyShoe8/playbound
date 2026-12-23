import { z } from "zod";
import { requireAdminSession } from "@/lib/requireAdmin";
import { picture } from "@/lib/avatar";
import { sameSiteChange } from "@/lib/profileUpload";
import User from "@/lib/models/User";
import ModeratorAuditLog from "@/lib/models/ModeratorAuditLog";

const candidate=z.object({userId:z.string().regex(/^[0-9a-f]{24}$/),revision:z.string().uuid()}).strict();
const decision=candidate.extend({action:z.enum(["approve","reject"])});

export async function GET(req:Request) {
  const {error}=await requireAdminSession();
  if(error)return error;
  const parsed=candidate.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if(!parsed.success)return new Response(null,{status:400});
  const user=await User.findOne({_id:parsed.data.userId,avatarRevision:parsed.data.revision,disabled:{$ne:true}})
    .select("_id +avatarCandidate");
  return user?.avatarCandidate ? picture(user.avatarCandidate) : new Response(null,{status:404});
}

export async function POST(req:Request) {
  const {session,error}=await requireAdminSession();
  if(error || !session)return error ?? new Response(null,{status:403});
  if(!sameSiteChange(req))return new Response(null,{status:403});
  const parsed=decision.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  const {userId,revision,action}=parsed.data;
  const actor=session.user;
  // Publish only the exact bytes the reviewer saw. Replacement and cancellation invalidate stale decisions.
  const result=await User.updateOne({_id:userId,disabled:{$ne:true},avatarRevision:revision,avatarCandidate:{$exists:true}},[
    {$set:action==="approve" ? {image:`/api/avatars/${userId}?v=${revision}`,avatarBytes:"$avatarCandidate",avatarRejected:false}
      : {avatarRejected:true}},
    {$unset:["avatarCandidate","avatarSubmittedAt","avatarRevision"]},
  ],{updatePipeline:true});
  if(!result.matchedCount)return Response.json({error:"That upload has changed. Refresh the queue."},{status:409});
  await ModeratorAuditLog.create({actorId:actor.id,actorUsername:actor.username,action:"avatar_"+action,
    targetType:"user",targetId:userId,meta:{revision}});
  return Response.json({success:true});
}
