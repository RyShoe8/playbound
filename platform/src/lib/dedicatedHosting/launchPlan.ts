import { planIncludes } from "./planFit";
import { preservedPackagePrices, type HostingTier, type HostingTierKey } from "./tier";

export const monthly = {
  basic: [9,17,24,32,42,55],
  pro: [13,24,35,44,60,76],
  extreme: [23,43,61,78,108,136],
};
export function launchPlan(key:HostingTierKey,current:HostingTier,source:HostingTier){
  const packages=preservedPackagePrices(current,[4,8,12,16,24,32].map((slots,order)=>({
    slots,order,priceCents:monthly[key][order]*100,enabled:true,currency:"usd",stripePriceId:null,
  })));
  const profiles=new Map(source.games.map(g=>[g.profileKey,g]));
  for(const g of current.games)profiles.set(g.profileKey,g);
  const games=[...profiles.values()].map(g=>planIncludes(key,g.profileKey)&&g.profileKey!=="ark-survival-ascended:base"
    ? g : {...g,enabled:false,newServerCreationEnabled:false});
  return {
    games, packages, salesEnabled:false, maxSavedServers:10,
    regions:current.regions.some(r=>r.salesEnabled)?current.regions:source.regions.filter(r=>r.key==="us-central"),
    resourceClass:{key:"rooms_"+key, slotsPerUnit:8, cpuPerUnit:2,
      memoryMbPerUnit:{basic:2048,pro:4096,extreme:8192}[key],
      storageGbPerUnit:Math.max(10,current.resourceClass.storageGbPerUnit)},
  };
}
