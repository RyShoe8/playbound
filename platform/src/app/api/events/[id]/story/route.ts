import { NextResponse } from "next/server";
import { z } from "zod";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { inPreview } from "@/lib/preview";
import { currentCampaign,persistCampaign } from "@/lib/events/campaignStore";
import { editStory,campaignSummary } from "@/lib/events/campaign";
import PlatformEvent from "@/lib/models/PlatformEvent";

const update=z.object({revision:z.number().int().nonnegative(),index:z.number().int().nonnegative(),field:z.enum(["briefing","recap"]),text:z.string().trim().max(2000)}).strict();
// No result submission from clients. Hosts may change only their own narration.
export async function PATCH(req:Request,ctx:{params:Promise<{id:string}>}){
  const {id}=await ctx.params;
  if(!inPreview("party") || !/^[a-f0-9]{24}$/.test(id))return new Response(null,{status:404});
  const user=await getFriendsUserId(req);
  if(!user)return new Response(null,{status:401});
  const parsed=update.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  const before=await currentCampaign(id);
  const parent=await PlatformEvent.findById(id).select("organizerId createdBy status eventType gameSlug editionSlug").lean();
  if(!before || !parent || parent.eventType!=="campaign" || parent.gameSlug!==before.gameSlug || (parent.editionSlug||"official")!==before.editionSlug || parent.status==="cancelled" || before.organizerId!==user || String(parent.organizerId||parent.createdBy)!==user)
    return new Response(null,{status:403});
  const {index,field,text,revision}=parsed.data;
  if(before.revision!==revision)return new Response(null,{status:409});
  if(!before.chapters[index] || (field==="recap" && !before.chapters[index].evidence))return new Response(null,{status:400});
  const after=editStory(before,user,index,field,text);
  try { await persistCampaign(before,after); }
  catch (err) {
    if (err instanceof Error && err.message.startsWith("Another session")) return new Response(null,{status:409});
    throw err;
  }
  return NextResponse.json(campaignSummary(after,user));
}
