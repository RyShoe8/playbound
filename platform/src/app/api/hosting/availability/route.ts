import {cacheLife} from "next/cache";
import {regionalInventory} from "@/lib/dedicatedHosting/capacity";
import {getTier, HOSTING_TIER_KEYS,type HostingTierKey} from "@/lib/dedicatedHosting/tier";

// Informational only. Checkout obtains the region lease and checks again.
async function snapshot(tier:HostingTierKey) {
  "use cache";
  cacheLife({stale:15,revalidate:30,expire:90});
  const plan=await getTier(tier);
  const region=plan.regions.find(r=>r.salesEnabled);
  if(!plan.salesEnabled||!region||plan.startsDisabled)return {slots:[],region:null};
  const result=await regionalInventory(region.key,new Date(),tier);
  return {slots:plan.packages.filter(p=>p.enabled&&p.stripePriceId&&p.slots<=result.availableSlots).map(p=>p.slots),region:region.key};
}
export async function GET(req:Request){
  const tier=HOSTING_TIER_KEYS.find(k=>k===new URL(req.url).searchParams.get("tier"));
  if(!tier)return Response.json({error:"Unknown tier"},{status:400});
  try{return Response.json(await snapshot(tier),{headers:{"Cache-Control":"no-store"}})}
  catch{return Response.json({error:"Inventory unavailable"},{status:503})}
}
