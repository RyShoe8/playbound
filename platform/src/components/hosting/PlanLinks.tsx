import Link from "next/link";
import {loadPublicTier} from "@/lib/dedicatedHosting/publicTier";
export async function PlanLinks({current}:{current:string}){
  const keys=["basic","pro","extreme"] as const;
  const tiers=await Promise.all(keys.map(key=>loadPublicTier(key)));
  return <nav aria-label="Compare hosting plans" className="grid gap-3 sm:grid-cols-3">{tiers.map(({tier,live},i)=>{
    const key=keys[i];
    const prices=tier.packages.filter(p=>p.enabled!==false).map(p=>p.priceCents);
    return <Link key={key} href={"/hosting/"+key} aria-current={current===key?"page":undefined}
      className="rounded-xl border border-border bg-card p-4 hover:border-primary aria-[current=page]:border-primary aria-[current=page]:bg-primary/10">
      <strong className="text-lg capitalize">{key}</strong>
      <span className="ml-3 text-sm text-primary">{prices.length?"From $"+(Math.min(...prices)/100).toFixed(2)+"/mo":"Pricing pending"}</span>
      <span className="mt-1 block text-sm text-muted-foreground">{tier.salesEnabled&&live?"View available packages":"Preview lineup"} →</span>
    </Link>;
  })}</nav>
}
