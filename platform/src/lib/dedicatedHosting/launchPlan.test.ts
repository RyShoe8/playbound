import { it,expect } from "vitest";
import { launchPlan } from "./launchPlan";
import type {HostingTier} from "./tier";
import {unitEnvelope} from "./resourceEnvelope";
const source = {packages:[],resourceClass:{storageGbPerUnit:5},regions:[{key:"us-central",salesEnabled:true}], games:["openttd:base","openra:ra2","xonotic:base","ark-survival-ascended:base"].map(profileKey=>({profileKey,enabled:true,newServerCreationEnabled:true}))} as unknown as HostingTier;
it.each([["basic",1,900,5500,2048],["pro",2,1300,7600,4096],["extreme",3,2300,13600,8192]] as const)("sets %s inventory, purchases and catalog", (key,count,low,high,mb)=>{
  const tier={...source,...launchPlan(key,source,source)};
  expect(tier.games.filter(g=>g.newServerCreationEnabled)).toHaveLength(count);
  expect(tier.games.at(-1)?.enabled).toBe(false);
  expect(tier.packages[0].priceCents).toBe(low);
  expect(tier.packages[5].priceCents).toBe(high);
  expect(tier.packages.every(p=>!p.stripePriceId)).toBe(true);
  expect([4,8,12,16,24,32].map(n=>unitEnvelope(tier,n).ramBytes/(mb*1024**2))).toEqual([1,1,2,2,3,4]);
});
