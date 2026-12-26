import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import DiscussionReaction from "@/lib/models/DiscussionReaction";
import DiscussionReply from "@/lib/models/DiscussionReply";
import DiscussionTopic from "@/lib/models/DiscussionTopic";
import User from "@/lib/models/User";
import { loadPosterGate } from "@/lib/discussion/permissions";

const schema = z.object({
  targetType: z.enum(["topic", "reply"]),
  targetId: z.string().regex(/^[0-9a-f]{24}$/i),
  value: z.union([z.literal(0),z.literal(-1),z.literal(1)]).default(1),
  reaction: z.literal("helpful").default("helpful"),
});

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  try {
    const raw = schema.parse(await req.json());
    await dbConnect();
    const gate = await loadPosterGate(session.user.id);
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status });
    }

    const reply = raw.targetType === "reply"
      ? await DiscussionReply.findOne({_id:raw.targetId,status:{$ne:"removed"}}).select("authorId topicId").lean() : null;
    if (raw.targetType === "reply" && !reply)
      return NextResponse.json({error:"Reply no longer available"},{status:404});
    const topic = await DiscussionTopic.findOne({_id:reply?.topicId ?? raw.targetId,status:{$ne:"removed"}}).select("authorId").lean();
    if (!topic) return NextResponse.json({error:"Discussion no longer available"},{status:404});
    if (raw.value && String((reply??topic).authorId)===session.user.id)
      return NextResponse.json({error:"You can’t vote on your own post."},{status:403});

    // One indexed row per voter and target. Older helpful reactions count as +1.
    const key={userId:session.user.id,targetType:raw.targetType,targetId:raw.targetId,reaction:"helpful"};
    const previous=raw.value===0
      ? await DiscussionReaction.findOneAndDelete(key).lean()
      : await DiscussionReaction.findOneAndUpdate(key,{$set:{value:raw.value}},{upsert:true,returnDocument:"before"}).lean();
    const old=previous ? previous.value??1 : 0;
    const delta=Number(raw.value===1)-Number(old===1);
    if (reply && delta) await User.updateOne({_id:reply.authorId},{$inc:{"community.helpfulCount":delta}});
    return NextResponse.json({success:true,value:raw.value});
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("Reaction error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
