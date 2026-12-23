import Link from "next/link";
import type { Metadata } from "next";
import { HostingFlow } from "@/components/hosting/HostingFlow";
import { PanelTour } from "@/components/hosting/PanelTour";
import { JsonLd, faqSchema, graph } from "@/components/JsonLd";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { hostingPlaces } from "@/lib/dedicatedHosting/hostingPlaces";
import { planQuestions } from "@/lib/dedicatedHosting/hostingPlan";
import { loadHostingInventory } from "@/lib/dedicatedHosting/inventory";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { packageLineup } from "@/lib/dedicatedHosting/packageLineup";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import { rankedHostingGames } from "@/lib/dedicatedHosting/publicLineup";
import { loadPublicTier } from "@/lib/dedicatedHosting/publicTier";
import { BASIC_DEFAULTS, HOSTING_TIER_KEYS } from "@/lib/dedicatedHosting/tier";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Dedicated Game Server Hosting | Arena, Forge and Orbit",
  description: "Rent an always-on dedicated game server from PlayBound, or host on your own PC, VPS or cloud account. Pick your games and see the plan and price that fit.",
  path: "/hosting",
});

export default async function HostingPage() {
  const [tiers, inventory, popular, marketing, available] = await Promise.all([
    Promise.all(HOSTING_TIER_KEYS.map((key) => loadPublicTier(key))),
    loadHostingInventory(),
    mostPopularGameSlugs(1000).catch(() => [] as string[]),
    loadHostingMarketing(), plannerData(),
  ]);
  const lineups = await Promise.all(tiers.map(async ({ tier, live }) => rankedHostingGames(await packageLineup(tier, live), inventory, popular)));
  const ranked = [...new Set(lineups.flat().map((game) => game.gameSlug))];
  // Offline review only. Never write invented offers or price ids to a tier.
  const sample = process.env.PLAYBOUND_LOCAL_PREVIEW==="1" && !available.plans.length;
  const planner = sample ? {...available, plans:[{
    tier:"basic",region:"us-central",label:"US Central · example",
    packages:BASIC_DEFAULTS.packages.map(p=>({slots:p.slots,price:p.priceCents})),
    sizes:Object.fromEntries(BASIC_DEFAULTS.games.map(({profileKey})=>[profileKey,[4,8]])),
  }]} : available;
  const places = hostingPlaces(tiers, planner.plans);
  const directory=[...new Map(planner.games.map(g=>[g.slug,g.title]))];
  const faq = (["arena", "forge", "orbit"] as const).map((option) => ({
    name: option[0].toUpperCase() + option.slice(1),
    items: planQuestions(option, { data: planner, boost: marketing.boost, name: option[0].toUpperCase() + option.slice(1) }).map(([q, a]) => ({ q, a })),
  }));

  return <div data-hosting-store className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
    <JsonLd data={graph(faqSchema(faq.flatMap((group) => group.items)))} />

    <header className="space-y-2" data-hosting-extra>
      <h1 className="text-3xl font-extrabold tracking-tight lg:text-4xl">Your own dedicated servers. Always on, even when you’re not.</h1>
      <p className="text-lg text-muted-foreground">Your friends can keep playing after you log off. Pick your games, choose how many can play, and pick a location.</p>
    </header>

    {sample && <p className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm"><strong>Local planner demo.</strong> Arena shows sample games, prices and sizes. No purchases or servers will be created.</p>}
    <HostingFlow data={planner} places={places} demo={sample} popular={ranked} boost={marketing.boost}
      partyGames={marketing.partyGames.map(({ slug, title, coverImage, origin }) => ({ slug, title, cover: coverImage, origin }))} />

    <div data-hosting-extra><PanelTour /></div>

    <div id="help" className="scroll-mt-24 space-y-6" data-hosting-extra>
      <h2 className="text-3xl font-bold">Questions</h2>
      {faq.map((group) => <details key={group.name} className="rounded-2xl border border-border bg-card p-5">
        <summary className="cursor-pointer text-lg font-bold">About {group.name}</summary>
        <div className="mt-3 divide-y divide-border">{group.items.map((item) => <div key={item.q} className="py-4"><h3 className="font-semibold">{item.q}</h3><p className="mt-1 text-sm text-muted-foreground">{item.a}</p></div>)}</div>
      </details>)}
      {directory.length > 0 && <details className="rounded-2xl border border-border bg-card p-5">
        <summary className="cursor-pointer text-lg font-bold">Server guides for {directory.length} games</summary>
        <p className="my-3 text-muted-foreground">Check supported editions, hardware estimates and which games you can rent today.</p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {directory.map(([slug, title]) => <li key={slug}><Link className="block rounded-lg px-3 py-3 hover:bg-secondary hover:underline" prefetch={false} href={`/hosting/${slug}`}>{title}</Link></li>)}
        </ul>
      </details>}
    </div>
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6"><div><h2 className="text-xl font-bold">Need a hand?</h2><p className="mt-1 text-sm text-muted-foreground">Open a support request in PlayBound or join the hosting support room on Discord.</p></div><div className="flex flex-wrap gap-3"><Link href="/hosting/servers" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-secondary">My Servers and support</Link><a href="/api/hosting/support/discord" target="_blank" rel="noopener noreferrer" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Discord support ↗</a></div></section>
  </div>;
}
