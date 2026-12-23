import { HostingSections } from "@/components/hosting/HostingSections";
import { BASIC_DEFAULTS } from "@/lib/dedicatedHosting/tier";
import { ServerPlanner } from "@/components/hosting/ServerPlanner";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import { PlanLinks } from "@/components/hosting/PlanLinks";
import { PanelTour } from "@/components/hosting/PanelTour";
import { PackageScope } from "@/components/hosting/PackageScope";
import Link from "next/link";
import { GameArt } from "@/components/GameArt";
import type { Metadata } from "next";
import { Check, Server, Users, Zap } from "lucide-react";
import { BasicSlotPicker } from "@/components/hosting/BasicSlotPicker";
import { HostingCatalogs } from "@/components/hosting/HostingCatalogs";
import { SlotPlanner } from "@/components/hosting/SlotPlanner";
import { JsonLd, faqSchema, graph } from "@/components/JsonLd";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { HostingRegionMap } from "@/components/hosting/HostingRegionMap";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { packageLineup } from "@/lib/dedicatedHosting/packageLineup";
import { loadPublicTier } from "@/lib/dedicatedHosting/publicTier";
import { hostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import { loadHostingInventory } from "@/lib/dedicatedHosting/inventory";
import { lineupCounts, featuredServers, rankedHostingGames } from "@/lib/dedicatedHosting/publicLineup";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Game Server Hosting | Arena, Forge and Orbit",
  description: "Keep a server running, host a private party on your spare slots, and bring four more friends with Party Boost. Switch games whenever you want.",
  path: "/hosting",
});

const BASIC_FEATURES = [
  "Switch games whenever you want",
  "Split slots across different servers or games",
  "Unused slots host private parties, and come back when the party ends",
  "Back up and restore supported worlds",
  "Manage maps and players from PlayBound",
  "Up to 3 admins on your plan",
];



export default async function HostingPage() {
  const [basic, inventory, popular, marketing, available] = await Promise.all([
    loadPublicTier("basic"),
    loadHostingInventory(),
    mostPopularGameSlugs(1000).catch(() => [] as string[]),
    loadHostingMarketing(), plannerData(),
  ]);
  const games = rankedHostingGames(await packageLineup(basic.tier, basic.live), inventory, popular);
  const artBySlug = await hostingGameArt(games.map((game) => game.gameSlug));
  const packages = [...basic.tier.packages].filter((pkg) => pkg.enabled !== false).sort((a, b) => a.order - b.order);
  const salesRegion = basic.tier.regions.find((r) => r.salesEnabled);
  const region = salesRegion?.label || "US Central";
  const {gameCount, serverChoiceCount: options} = lineupCounts(games);
  // Offline review only. Never write invented offers or price ids to a tier.
  const sample = process.env.PLAYBOUND_LOCAL_PREVIEW==="1" && !available.plans.length;
  const planner = sample ? {...available, plans:[{
    tier:"basic",region:"us-central",label:"US Central · example",
    packages:BASIC_DEFAULTS.packages.map(p=>({slots:p.slots,price:p.priceCents})),
    sizes:Object.fromEntries(BASIC_DEFAULTS.games.map(({profileKey})=>[profileKey,[4,8]])),
  }]} : available;
  const directory=[...new Map(planner.games.map(g=>[g.slug,g.title]))];
  const boost = marketing.boost;
  const cheapest = packages[0];

  const faq = [
    { q: "What is a slot?", a: "One spot for a player on a server PlayBound runs for you. You can run one dedicated server for every eight slots, rounded up. A 12-slot subscription supports two running servers. Stopped servers keep their settings." },
    { q: "What happens to my slots when a party ends?", a: "They come straight back to your plan. A party only holds slots while it is running, so you can start another party or another server right away." },
    ...(boost.enabled ? [{ q: "What is Party Boost?", a: `A hosting subscription can add up to ${boost.seats} extra slots to any party you join, even when all your slots are busy. One boost per party and one party at a time per plan, shared with your admins. Game and capacity limits apply. Dedicated server size stays the same.` }] : []),
    { q: "Do my friends need a subscription?", a: "No. Friends join for free. Only the person renting a server needs a plan." },
    { q: "Are party worlds saved?", a: `On supported games, choose Save this world before you start. Saved worlds you don't play for ${marketing.savedWorldRetentionDays} days are deleted.` },
    { q: "Can I switch games?", a: "Yes. Stop a server and start a different game on the same slots, with no charge for switching. Stopped servers keep their settings." },
  ];

  const ways = [
    { icon: Server, title: "Your own server", text: "Manage your server with up to three admins. Check each game for map controls, world backups and idle limits." },
    { icon: Users, title: "Private party server", text: "Start a party on your spare slots. It runs while you play and hands the slots back the moment you're done." },
    ...(boost.enabled ? [{ icon: Zap, title: "Party Boost", text: `Add up to ${boost.seats} slots to any party you join, even when every slot is busy. Your friends see who made room.` }] : []),
  ];

  return <PackageScope><div data-hosting-store className="w-full space-y-8 px-4 py-7 sm:px-6 lg:px-8">


    <JsonLd data={graph(faqSchema(faq))} />

    <section className="relative overflow-hidden rounded-3xl border border-border bg-card">
      <div className="absolute inset-0 grid grid-cols-3 sm:grid-cols-4 lg:left-1/3 lg:grid-cols-4" aria-hidden="true">
        {featuredServers(games).map(({gameSlug, title}) => <GameArt key={gameSlug} game={{ title, status: "published", art: artBySlug[gameSlug]?.art || { from: "#1e293b", to: "#0f172a", icon: "Gamepad2" }, coverImage: artBySlug[gameSlug]?.coverImage || undefined }} className="size-full" showTitle={false} />)}
        <div className="absolute inset-0 bg-card/85 lg:bg-gradient-to-r lg:from-card lg:via-card/75 lg:to-card/20" />
      </div>
      <div className="relative max-w-3xl space-y-6 p-8 sm:p-12 lg:py-20">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">PlayBound Hosting</p>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">Who gets to keep playing when the host logs off?</h1>
        <p className="text-lg text-muted-foreground">Everyone, if you have a dedicated server. Pick your games and group size to compare renting one from PlayBound, using your own computer or running one in your cloud account.</p>
        <dl className="grid max-w-xl grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat value={gameCount} label="Arena Basic games" />
          <Stat value={marketing.partyGameCount} label="party games" />
          <Stat value={options} label="server options" />
          {boost.enabled && <div><dt className="text-xs font-semibold text-primary">Party Boost</dt><dd className="text-3xl font-bold">+{boost.seats} slots</dd></div>}
        </dl>
        <div className="flex flex-wrap gap-3">
          <Link href="#server-planner" className="rounded-lg bg-primary px-5 py-3 font-semibold text-primary-foreground">{cheapest ? `Plan a server · from $${(cheapest.priceCents / 100).toFixed(2)}/mo` : "See plans"}</Link>
          <a href="#panel-tour" className="rounded-lg border border-border bg-card/90 px-5 py-3 font-semibold">Try the panel</a>
          <a href="#dedicated-games" className="rounded-lg border border-border bg-card/90 px-5 py-3 font-semibold">Dedicated servers</a>
          <a href="#party-games" className="rounded-lg border border-border bg-card/90 px-5 py-3 font-semibold">Party games</a>
        </div>
      </div>
    </section>

    {sample && <p className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm"><strong>Local planner demo.</strong> Arena shows sample games, prices and slot sizes. No purchases or servers will be created.</p>}
    <ServerPlanner data={planner} demo={sample} />
    <HostingSections dedicated={gameCount} party={marketing.partyGameCount}>
      <div id="packages" className="space-y-7">
        <section className="space-y-5"><h2 className="text-3xl font-bold">PlayBound Arena</h2><PlanLinks current="basic" /></section>
    <SlotPlanner freePartySize={marketing.freePartySize} packages={packages} boostSeats={boost.seats} boostEnabled={boost.enabled} />

    <section className="space-y-6">
      <div><h2 className="text-3xl font-bold">{ways.length === 3 ? "Three ways" : "Two ways"} your slots work for you</h2><p className="text-muted-foreground">Split your slots across servers or use them for a private session.</p></div>
      <div className={`grid gap-4 ${ways.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {ways.map(({ icon: Icon, title, text }) => <article key={title} className="rounded-2xl border border-border bg-card p-6">
          <Icon className="size-6 text-primary" aria-hidden />
          <h3 className="mt-4 text-xl font-bold">{title}</h3>
          <p className="mt-2 text-sm text-muted-foreground">{text}</p>
        </article>)}
      </div>
    </section>
        <section id="plans" className="space-y-6">
      <div><h2 className="text-3xl font-bold">Pick your Arena slots</h2><p className="text-muted-foreground">Start small, change size any time. {region}.</p></div>
      <article className="grid gap-8 rounded-2xl border border-primary/50 bg-card p-5 sm:p-8 lg:grid-cols-2">
        <div>
          <Server className="mb-4 text-primary" aria-hidden />
          <h3 className="text-2xl font-bold">Basic</h3>
          <p className="mt-2 text-sm text-muted-foreground">Split your slots between games and change what you host as your group moves on.</p>
          <ul className="mt-5 space-y-2 text-sm">{[...BASIC_FEATURES, ...(boost.enabled ? [`Party Boost: +${boost.seats} slots in any party you join`] : [])].map((feature) => <li key={feature} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{feature}</li>)}</ul>
        </div>
        <div className="space-y-4">
          <ul className="space-y-1 text-sm text-muted-foreground">
            {packages.map((p) => <li key={p.slots}><strong className="text-foreground">{p.slots} slots</strong> · {planExample(p.slots)}</li>)}
          </ul>
          <BasicSlotPicker regions={basic.tier.regions.filter(r=>r.salesEnabled).map(({key,label})=>({key,label}))} packages={packages} available={basic.live && basic.tier.salesEnabled} region={region} regionKey={salesRegion?.key || ""} />
          <Link href="/hosting/basic" className="inline-flex text-sm font-semibold text-primary hover:underline">Full plan details →</Link>
        </div>
      </article>
    </section>
        <details className="rounded-xl border border-border bg-card p-5">
          <summary className="cursor-pointer font-bold">What can I do with my slots?</summary>
          <div className="mt-6 space-y-6"><section className="space-y-6">
      <div><h2 className="text-3xl font-bold">Free parties, and what hosting adds</h2><p className="text-muted-foreground">Friends never need a subscription to join you.</p></div>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[34rem] text-sm">
          <thead><tr className="border-b border-border text-left"><th className="p-4 font-semibold">&nbsp;</th><th className="p-4 font-semibold">Free</th><th className="p-4 font-semibold text-primary">With PlayBound Hosting</th></tr></thead>
          <tbody>
            {([
              ["Parties for every multiplayer game", "Yes", "Yes"],
              ["Party size", `${marketing.freePartySize} players`, boost.enabled ? `Up to ${boost.seats} extra slots with Party Boost` : "Standard party limits"],
              ["Where party servers run", "Shared community hosting", "Community capacity or spare private slots"],
              ["Simultaneous servers", "No", "One per eight slots, rounded up"],
              ["World backups and restore", "No", "Yes, on supported games"],
              ["Admins", "No", "Up to 3"],
            ] as const).map(([label, free, paid]) => <tr key={label} className="border-b border-border last:border-0"><th scope="row" className="p-4 text-left font-medium">{label}</th><td className="p-4 text-muted-foreground">{free}</td><td className="p-4 font-medium">{paid}</td></tr>)}
          </tbody>
        </table>
      </div>
    </section></div>
        </details>
      </div>
      <HostingCatalogs packages={packages} plan="Basic" games={games} art={artBySlug} partyGames={marketing.partyGames} boost={boost} />
      <PanelTour />
      <div id="locations"><section className="rounded-2xl border border-border bg-card p-6 lg:p-8"><div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-bold">Where we host</h2><p className="mt-2 text-sm text-muted-foreground">Available hosting regions appear on this map as they come online. Choose the region closest to your players when you subscribe.</p></div><Link href="/hosting/servers" className="text-sm font-semibold text-primary hover:underline">Manage your servers →</Link></div><HostingRegionMap regions={basic.tier.regions} /></section></div>
      <div id="help" className="space-y-6">{directory.length>0 && <details className="rounded-xl border border-border bg-card p-5">
      <summary className="cursor-pointer font-semibold">Server guides for {directory.length} games</summary>
      <p className="my-3 text-muted-foreground">Check supported editions, hardware estimates and which games you can rent today.</p>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {directory.map(([slug,title])=><li key={slug}><Link className="block rounded-lg px-3 py-3 hover:bg-secondary hover:underline" prefetch={false} href={`/hosting/${slug}`}>{title}</Link></li>)}
      </ul></details>}
      <section className="space-y-4">
      <h2 className="text-3xl font-bold">Questions</h2>
      <div className="divide-y divide-border rounded-2xl border border-border bg-card">
        {faq.map((item) => <details key={item.q} className="group p-5">
          <summary className="cursor-pointer list-none font-semibold marker:hidden">{item.q}<span className="float-right text-muted-foreground group-open:rotate-45 motion-safe:transition-transform" aria-hidden>+</span></summary>
          <p className="mt-2 text-sm text-muted-foreground">{item.a}</p>
        </details>)}
      </div>
    </section>

    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6"><div><h2 className="text-xl font-bold">Need a hand with your server?</h2><p className="mt-1 text-sm text-muted-foreground">Open a support request in PlayBound or join the dedicated-server support room on Discord.</p></div><div className="flex flex-wrap gap-3"><Link href="/hosting/servers" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-secondary">PlayBound support</Link><a href="/api/hosting/support/discord" target="_blank" rel="noopener noreferrer" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Discord support ↗</a></div></section></div>
    </HostingSections>
  </div></PackageScope>;
}

function Stat({ value, label }: { value: number; label: string }) {
  return <div className="flex flex-col-reverse"><dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="text-3xl font-black tabular-nums">{value}</dd></div>;
}

/** Plain examples of what a plan size covers, so a number means a night. */
function planExample(slots: number): string {
  if (slots <= 4) return "a server for four friends, or a 4-player party whenever you want.";
  if (slots <= 8) return "a server for four regulars, plus a 4-player party tonight.";
  if (slots <= 12) return "an 8-player server for your regulars, plus a 4-player party on the side.";
  return `a ${slots - 8}-player community server, plus an 8-player party when the group grows.`;
}
