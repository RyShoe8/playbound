import Link from "next/link";
import type { Metadata } from "next";
import { GameArt } from "@/components/GameArt";
import { ArenaPackages } from "@/components/hosting/ArenaPackages";
import { HostingRegionMap } from "@/components/hosting/HostingRegionMap";
import { OptionSection, PackageScope } from "@/components/hosting/PackageScope";
import { PanelTour } from "@/components/hosting/PanelTour";
import { ServerPlanner } from "@/components/hosting/ServerPlanner";
import { SlotPlanner } from "@/components/hosting/SlotPlanner";
import { JsonLd, faqSchema, graph } from "@/components/JsonLd";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { loadHostingInventory } from "@/lib/dedicatedHosting/inventory";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { packageLineup } from "@/lib/dedicatedHosting/packageLineup";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import { hostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import { featuredServers, rankedHostingGames } from "@/lib/dedicatedHosting/publicLineup";
import { loadPublicTier } from "@/lib/dedicatedHosting/publicTier";
import { BASIC_DEFAULTS, HOSTING_TIER_KEYS } from "@/lib/dedicatedHosting/tier";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Game Server Hosting | Arena, Forge and Orbit",
  description: "Rent a game server from PlayBound, host on your own PC or VPS, or use your own cloud account. Pick your games and see the size and price that fit.",
  path: "/hosting",
});

const ARENA_FEATURES = [
  "Switch games whenever you want",
  "Split slots across different servers or games",
  "Unused slots host private parties, and come back when the party ends",
  "Back up and restore supported worlds",
  "Manage maps and players from PlayBound",
  "Up to 3 admins on your plan",
];

export default async function HostingPage() {
  const [tiers, inventory, popular, marketing, available] = await Promise.all([
    Promise.all(HOSTING_TIER_KEYS.map((key) => loadPublicTier(key))),
    loadHostingInventory(),
    mostPopularGameSlugs(1000).catch(() => [] as string[]),
    loadHostingMarketing(), plannerData(),
  ]);
  const boost = marketing.boost;
  const lineups = await Promise.all(tiers.map(async ({ tier, live }) => rankedHostingGames(await packageLineup(tier, live), inventory, popular)));
  const artBySlug = await hostingGameArt([...new Set(lineups.flat().map((game) => game.gameSlug))]);
  const plans = tiers.map(({ tier, live }, i) => {
    const region = tier.regions.find((r) => r.salesEnabled);
    return {
      key: tier.key,
      name: tier.key[0].toUpperCase() + tier.key.slice(1),
      available: live && tier.salesEnabled && !!region,
      region: region?.label || "Regions pending",
      regionKey: region?.key || "",
      regions: tier.regions.filter((r) => r.salesEnabled).map(({ key, label }) => ({ key, label })),
      packages: tier.packages.filter((pkg) => pkg.enabled !== false).sort((a, b) => a.order - b.order).map(({ slots, priceCents }) => ({ slots, priceCents })),
      features: [...ARENA_FEATURES, ...(boost.enabled ? [`Party Boost: +${boost.seats} slots in any party you join`] : [])],
      games: lineups[i],
    };
  });
  const [basic] = plans;
  // Offline review only. Never write invented offers or price ids to a tier.
  const sample = process.env.PLAYBOUND_LOCAL_PREVIEW==="1" && !available.plans.length;
  const planner = sample ? {...available, plans:[{
    tier:"basic",region:"us-central",label:"US Central · example",
    packages:BASIC_DEFAULTS.packages.map(p=>({slots:p.slots,price:p.priceCents})),
    sizes:Object.fromEntries(BASIC_DEFAULTS.games.map(({profileKey})=>[profileKey,[4,8]])),
  }]} : available;
  const directory=[...new Map(planner.games.map(g=>[g.slug,g.title]))];

  const arenaFaq = [
    { q: "What is a slot?", a: "One spot for a player on a server PlayBound runs for you. You can run one dedicated server for every eight slots, rounded up. A 12-slot subscription supports two running servers. Stopped servers keep their settings." },
    { q: "What happens to my slots when a party ends?", a: "They come straight back to your plan. A party only holds slots while it is running, so you can start another party or another server right away." },
    ...(boost.enabled ? [{ q: "What is Party Boost?", a: `A hosting subscription can add up to ${boost.seats} extra slots to any party you join, even when all your slots are busy. One boost per party and one party at a time per plan, shared with your admins. Game and capacity limits apply. Dedicated server size stays the same.` }] : []),
    { q: "Do my friends need a subscription?", a: "No. Friends join for free. Only the person renting a server needs a plan." },
    { q: "Are party worlds saved?", a: `On supported games, choose Save this world before you start. Saved worlds you don't play for ${marketing.savedWorldRetentionDays} days are deleted.` },
    { q: "Can I switch games?", a: "Yes. Stop a server and start a different game on the same slots, with no charge for switching. Stopped servers keep their settings." },
  ];
  const onSale = (key: "forge" | "orbit") => available.software?.[key];
  const licenseFaq = { q: "How many servers can I run on one license?", a: "As many as your machines and games allow. The license counts the machines you connect, not the game servers on them. Forge and Orbit share one license." };
  const forgeFaq = [
    { q: "What do I need for Forge?", a: "A Windows PC or an Ubuntu machine, at home or rented. Some games only run on one of the two, and a few need your own game files. The game list on this page shows which." },
    licenseFaq,
    { q: "Do my servers stop when I close PlayBound?", a: "No. The host keeps running after you close PlayBound. A home computer must stay awake." },
    ...(onSale("forge") ? [] : [{ q: "Can I buy Forge today?", a: "Not yet. Forge is in a private pilot. You can plan your setup here now." }]),
  ];
  const orbitFaq = [
    { q: "What does Orbit cost?", a: "Two things: a PlayBound software license, and the cloud server itself. Amazon bills you directly for the server." },
    { q: "Which cloud does Orbit use?", a: "Amazon Lightsail, in your own account. You own the servers." },
    { q: "How do I stop the cloud charges?", a: "Delete the server in your cloud account. Closing PlayBound, stopping a game or canceling your license does not stop provider charges." },
    ...(onSale("orbit") ? [] : [{ q: "Can I buy Orbit today?", a: "Not yet. Orbit is in a private pilot. You can plan your setup here now." }]),
  ];

  return <PackageScope inPlace><div data-hosting-store className="w-full space-y-8 px-4 py-7 sm:px-6 lg:px-8">
    <JsonLd data={graph(faqSchema([...arenaFaq, ...forgeFaq, ...orbitFaq]))} />

    <section className="relative overflow-hidden rounded-3xl border border-border bg-card">
      <div className="absolute inset-y-0 right-0 left-1/3 hidden grid-cols-4 md:grid" aria-hidden="true">
        {featuredServers(basic.games).slice(0, 4).map(({ gameSlug, title }) => <GameArt key={gameSlug} game={{ title, status: "published", art: artBySlug[gameSlug]?.art || { from: "#1e293b", to: "#0f172a", icon: "Gamepad2" }, coverImage: artBySlug[gameSlug]?.coverImage || undefined }} className="size-full" showTitle={false} />)}
        <div className="absolute inset-0 bg-gradient-to-r from-card via-card/75 to-card/20" />
      </div>
      <div className="relative max-w-3xl space-y-3 p-6 sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">PlayBound Hosting</p>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">Where should your server run?</h1>
        <p className="text-lg text-muted-foreground">Choose one of three ways to host. Each tab walks you through its own setup and price.</p>
      </div>
    </section>

    {sample && <p className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm"><strong>Local planner demo.</strong> Arena shows sample games, prices and slot sizes. No purchases or servers will be created.</p>}
    <ServerPlanner data={planner} demo={sample} popular={basic.games.map((game) => game.gameSlug)} />

    <OptionSection option="arena" className="space-y-10">
      <ArenaPackages plans={plans} art={artBySlug} partyGames={marketing.partyGames} boost={boost} />
      <details className="rounded-2xl border border-border bg-card p-5">
        <summary className="cursor-pointer text-lg font-bold">How slots work</summary>
        <div className="mt-5"><SlotPlanner freePartySize={marketing.freePartySize} packages={basic.packages} boostSeats={boost.seats} boostEnabled={boost.enabled} /></div>
      </details>
    </OptionSection>

    <PanelTour />

    <OptionSection option="arena">
      <section id="locations" className="scroll-mt-24 rounded-2xl border border-border bg-card p-6 lg:p-8"><h2 className="text-2xl font-bold">Where we host</h2><p className="mt-2 text-sm text-muted-foreground">Regions appear on this map as they come online. Choose the one closest to your players when you subscribe.</p><HostingRegionMap regions={tiers[0].tier.regions} /></section>
    </OptionSection>

    <div id="help" className="scroll-mt-24 space-y-6">
      <h2 className="text-3xl font-bold">Questions</h2>
      <OptionSection option="arena"><Faq items={arenaFaq} /></OptionSection>
      <OptionSection option="forge"><Faq items={forgeFaq} /></OptionSection>
      <OptionSection option="orbit"><Faq items={orbitFaq} /></OptionSection>
      {directory.length > 0 && <details className="rounded-xl border border-border bg-card p-5">
        <summary className="cursor-pointer font-semibold">Server guides for {directory.length} games</summary>
        <p className="my-3 text-muted-foreground">Check supported editions, hardware estimates and which games you can rent today.</p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {directory.map(([slug, title]) => <li key={slug}><Link className="block rounded-lg px-3 py-3 hover:bg-secondary hover:underline" prefetch={false} href={`/hosting/${slug}`}>{title}</Link></li>)}
        </ul>
      </details>}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6"><div><h2 className="text-xl font-bold">Need a hand with your server?</h2><p className="mt-1 text-sm text-muted-foreground">Open a support request in PlayBound or join the dedicated-server support room on Discord.</p></div><div className="flex flex-wrap gap-3"><Link href="/hosting/servers" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-secondary">My servers and support</Link><a href="/api/hosting/support/discord" target="_blank" rel="noopener noreferrer" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Discord support ↗</a></div></section>
    </div>
  </div></PackageScope>;
}

function Faq({ items }: { items: { q: string; a: string }[] }) {
  return <div className="divide-y divide-border rounded-2xl border border-border bg-card">
    {items.map((item) => <details key={item.q} className="group p-5">
      <summary className="cursor-pointer list-none font-semibold marker:hidden">{item.q}<span className="float-right text-muted-foreground group-open:rotate-45 motion-safe:transition-transform" aria-hidden>+</span></summary>
      <p className="mt-2 text-sm text-muted-foreground">{item.a}</p>
    </details>)}
  </div>;
}
