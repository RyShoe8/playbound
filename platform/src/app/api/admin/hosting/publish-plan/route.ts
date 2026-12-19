import {requireAdminSession} from "@/lib/requireAdmin";
import {getTier,saveTier,HOSTING_TIER_KEYS} from "@/lib/dedicatedHosting/tier";
import {launchPlan} from "@/lib/dedicatedHosting/launchPlan";
import {basicSalesBlockers} from "@/lib/dedicatedHosting/salesReadiness";
import {syncTierStripePrices} from "@/lib/dedicatedHosting/stripePrices";
import {HOSTING_TIER_TAG} from "@/lib/dedicatedHosting/publicTier";
import {revalidateTag} from "next/cache";
import {regionalInventory} from "@/lib/dedicatedHosting/capacity";
import {z} from "zod";

export const maxDuration=60;
export async function POST(req:Request){
  const {error}=await requireAdminSession();
  if(error)return error;
  if(req.headers.get("origin")!==new URL(req.url).origin)return Response.json({error:"Invalid origin"},{status:403});
  const parsed=z.object({tier:z.enum(HOSTING_TIER_KEYS),confirm:z.literal("publish-rooms-v1")}).strict().safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return Response.json({error:"Choose a plan"},{status:400});
  const key=parsed.data.tier;
  try{
    const [current,all,basic]=await Promise.all([getTier(key),getTier("extreme"),getTier("basic")]);
    if(current.salesEnabled&&current.resourceClass.key==="rooms_"+key)throw Error("Plan already published");
    if(current.startsDisabled)throw Error("Server starts are paused");
    const draft=launchPlan(key,current,{...all,regions:basic.regions});
    const region=draft.regions.find(r=>r.salesEnabled);
    if(!region)throw Error("Enable a sales region first");
    if(!process.env.STRIPE_SECRET_KEY||!process.env.STRIPE_WEBHOOK_SECRET)throw Error("Stripe is not configured");
    await saveTier(key,draft);
    await syncTierStripePrices(key);
    const synced=await getTier(key);
    const blockers=basicSalesBlockers(synced,{secretKey:process.env.STRIPE_SECRET_KEY,webhookSecret:process.env.STRIPE_WEBHOOK_SECRET,vercelEnv:process.env.VERCEL_ENV});
    if(blockers.length)throw Error(blockers.join(", "));
    const inventory=await regionalInventory(region.key,new Date(),key);
    if(inventory.reason&&inventory.reason!=="SOLD_OUT")throw Error(inventory.reason);
    await saveTier(key,{salesEnabled:true});
    return Response.json({ok:true,availableSlots:inventory.availableSlots});
  }catch(e){return Response.json({error:e instanceof Error?e.message:"Unable to publish"},{status:409});}
  finally{revalidateTag(HOSTING_TIER_TAG,{expire:0});}
}
