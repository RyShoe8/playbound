"use client";

import Link from "next/link";
import { NavIcon } from "@/components/shell/NavIcon";
import type { HostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import type { HostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { lineupCounts } from "@/lib/dedicatedHosting/publicLineup";
import type { PublicHostingGame } from "@/lib/dedicatedHosting/publicTier";
import { BasicSlotPicker } from "./BasicSlotPicker";
import { HostingCatalogs } from "./HostingCatalogs";
import { usePackage } from "./PackageScope";

export type ArenaPackage = {
  key: string;
  name: string;
  available: boolean;
  region: string;
  regionKey: string;
  regions: { key: string; label: string }[];
  packages: { slots: number; priceCents: number }[];
  features: string[];
  games: PublicHostingGame[];
};

/** Step 2 of the Arena tab, then the games the chosen package can run. */
export function ArenaPackages({ plans, art, partyGames, boost }: {
  plans: ArenaPackage[];
  art: Record<string, HostingGameArt>;
  partyGames: HostingMarketing["partyGames"];
  boost: HostingMarketing["boost"];
}) {
  const { tier, choose } = usePackage();
  const plan = plans.find((p) => p.key === tier) ?? plans[0];
  return <div className="space-y-10">
    <section id="plans" className="scroll-mt-24 space-y-5">
      <h2 id="packages" className="pbp-step-title" tabIndex={-1}><span>2</span><span>Choose your package</span></h2>
      <div role="group" aria-label="Arena packages" className="grid gap-3 sm:grid-cols-3">
        {plans.map((p) => {
          const prices = p.packages.map((pkg) => pkg.priceCents);
          return <button key={p.key} type="button" aria-pressed={p.key === plan.key} onClick={() => choose({ tier: p.key })} className="pbp-choice">
            <strong className="block text-lg">{p.name}</strong>
            <span className="block text-sm text-muted-foreground">{lineupCounts(p.games).gameCount} games to host</span>
            <span className="block text-sm text-muted-foreground">{prices.length ? `From $${(Math.min(...prices) / 100).toFixed(2)}/month` : "Pricing pending"}{p.available ? "" : " · preview"}</span>
          </button>;
        })}
      </div>
      <article className="grid items-start gap-8 rounded-2xl border border-border bg-card p-5 sm:p-7 lg:grid-cols-2">
        <div>
          <h3 className="text-xl font-bold">What you get with {plan.name}</h3>
          <ul className="mt-4 space-y-2.5 text-sm">{plan.features.map((feature) => <li key={feature} className="flex items-start gap-2.5"><NavIcon name="owned" size={20} className="shrink-0" />{feature}</li>)}</ul>
          <Link href={`/hosting/${plan.key}`} className="mt-5 inline-flex text-sm font-semibold text-primary hover:underline">Full {plan.name} details →</Link>
        </div>
        <BasicSlotPicker key={plan.key} tier={plan.key} regions={plan.regions} packages={plan.packages} available={plan.available} region={plan.region} regionKey={plan.regionKey} />
      </article>
    </section>
    <HostingCatalogs packages={plan.packages} plan={plan.name} games={plan.games} art={art} partyGames={partyGames} boost={boost} />
  </div>;
}
