import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { Check, Network, Server, Users, Zap } from "lucide-react";
import { BasicSlotPicker } from "@/components/hosting/BasicSlotPicker";
import { HostingGameGrid } from "@/components/hosting/HostingGameGrid";
import { ConnectShowcase } from "@/components/hosting/ConnectShowcase";
import { SlotPlanner } from "@/components/hosting/SlotPlanner";
import { JsonLd, faqSchema, graph } from "@/components/JsonLd";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { HostingRegionMap } from "@/components/hosting/HostingRegionMap";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { loadPublicTier, publicGames } from "@/lib/dedicatedHosting/publicTier";
import { hostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import { loadHostingInventory } from "@/lib/dedicatedHosting/inventory";
import { rankedHostingGames } from "@/lib/dedicatedHosting/publicLineup";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Game Server Hosting — One Subscription, Your Whole Game Night",
  description: "Keep a server running, host a private party on your spare slots, and bring four more friends with Party Boost. Switch games whenever you want.",
  path: "/hosting",
});

const BASIC_FEATURES = [
  "Switch games whenever you want",
  "Split slots across servers and parties",
  "Unused slots host private parties, and come back when the party ends",
  "Back up and restore supported worlds",
  "Manage maps and players from PlayBound",
  "Up to 3 admins on your plan",
];

const HOSTING_HERO_GAMES: Record<string, string> = {
  openra: "OpenRA",
  mindustry: "Mindustry",
  supertuxkart: "SuperTuxKart",
  xonotic: "Xonotic",
  openttd: "OpenTTD",
  hedgewars: "Hedgewars",
  "warzone-2100": "Warzone 2100",
  "0ad": "0 A.D.",
};

export default async function HostingPage() {
  const [basic, inventory, popular, marketing] = await Promise.all([
    loadPublicTier("basic"),
    loadHostingInventory(),
    mostPopularGameSlugs(1000).catch(() => [] as string[]),
    loadHostingMarketing(),
  ]);
  const games = rankedHostingGames(publicGames(basic.tier), inventory, popular);
  const artBySlug = await hostingGameArt(games.map((game) => game.gameSlug));
  const packages = [...basic.tier.packages].filter((pkg) => pkg.enabled !== false).sort((a, b) => a.order - b.order);
  const salesRegion = basic.tier.regions.find((r) => r.salesEnabled);
  const region = salesRegion?.label || "US Central";
  const editionCount = games.reduce((sum, game) => sum + game.editions.length, 0);
  const boost = marketing.boost;
  const cheapest = packages[0];

  const faq = [
    { q: "What is a slot?", a: "One player's seat on a server PlayBound runs for you. A plan is a pool of slots you can split however you like: one big server, several small ones, or a server plus a party." },
    { q: "What happens to my slots when a party ends?", a: "They come straight back to your plan. A party only holds slots while it is running, so you can start another party or another server right away." },
    ...(boost.enabled ? [{ q: "What is Party Boost?", a: `Every hosting subscription adds ${boost.seats} extra seats to any party you join, even when all your slots are busy. One boost per plan is in use at a time, shared with your admins.` }] : []),
    { q: "Do my friends need a subscription?", a: "No. Only the person hosting needs a plan. Everyone else joins for free." },
    { q: "Are party worlds saved?", a: `Only if you choose Save this world before you start. Saved worlds you don't play for ${marketing.savedWorldRetentionDays} days are deleted.` },
    { q: "Can I switch games?", a: "Yes. Stop a server and start a different game on the same slots, with no charge for switching. Stopped servers keep their settings." },
  ];

  const ways = [
    { icon: Server, title: "Always-on server", text: "Persistent worlds and community servers that run all week, with backups, maps, admin tools and up to 3 admins." },
    { icon: Users, title: "Private party server", text: "Start a party on your spare slots. It runs while you play and hands the slots back the moment you're done." },
    ...(boost.enabled ? [{ icon: Zap, title: "Party Boost", text: `Add ${boost.seats} seats to any party you join, even when every slot is busy. Your friends see who made room.` }] : []),
  ];

  return <main className="w-full space-y-16 px-4 py-10 sm:px-6 lg:px-8">
    <JsonLd data={graph(faqSchema(faq))} />

    <section className="relative overflow-hidden rounded-3xl border border-border bg-card">
      <div className="absolute inset-0 grid grid-cols-3 sm:grid-cols-4 lg:left-1/3 lg:grid-cols-4" aria-hidden="true">
        {Object.entries(HOSTING_HERO_GAMES).map(([slug, name]) => <div key={slug} className="relative overflow-hidden"><Image src={`/games/${slug}/cover.webp`} alt={`${name} cover art`} fill priority={slug === "openra"} sizes="(max-width: 1024px) 33vw, 17vw" className="object-cover" /></div>)}
        <div className="absolute inset-0 bg-card/85 lg:bg-gradient-to-r lg:from-card lg:via-card/75 lg:to-card/20" />
      </div>
      <div className="relative max-w-3xl space-y-6 p-8 sm:p-12 lg:py-20">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">PlayBound Hosting</p>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">One subscription. Your whole game night.</h1>
        <p className="text-lg text-muted-foreground">Keep a server running, spin up a private party on your spare slots{boost.enabled ? `, and bring ${boost.seats} more friends with Party Boost` : ""}. Switch games whenever the night takes a different turn.</p>
        <dl className="grid max-w-xl grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat value={games.length} label="games to host" />
          <Stat value={marketing.partyGameCount} label="party games" />
          {editionCount ? <Stat value={editionCount} label="extra editions" /> : null}
          {marketing.connectGames.length ? <Stat value={marketing.connectGames.length} label="made online" /> : null}
        </dl>
        <div className="flex flex-wrap gap-3">
          <Link href="#plans" className="rounded-lg bg-primary px-5 py-3 font-semibold text-primary-foreground">{cheapest ? `See plans · from $${(cheapest.priceCents / 100).toFixed(2)}/mo` : "See plans"}</Link>
          <Link href="/friends" className="rounded-lg border border-border px-5 py-3 font-semibold">Start a free party</Link>
        </div>
      </div>
    </section>

    <SlotPlanner packages={packages} boostSeats={boost.seats} boostEnabled={boost.enabled} />

    <section className="space-y-6">
      <div><h2 className="text-3xl font-bold">{ways.length === 3 ? "Three ways" : "Two ways"} your slots work for you</h2><p className="text-muted-foreground">Same plan, same slots. Use them however tonight needs.</p></div>
      <div className={`grid gap-4 ${ways.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {ways.map(({ icon: Icon, title, text }) => <article key={title} className="rounded-2xl border border-border bg-card p-6">
          <Icon className="size-6 text-primary" aria-hidden />
          <h3 className="mt-4 text-xl font-bold">{title}</h3>
          <p className="mt-2 text-sm text-muted-foreground">{text}</p>
        </article>)}
      </div>
    </section>

    {marketing.connectGames.length ? <section className="space-y-6 rounded-3xl border border-border bg-gradient-to-br from-primary/15 via-card to-card p-6 sm:p-10">
      <div className="max-w-3xl space-y-3">
        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-primary"><Network className="size-4" aria-hidden /> PlayBound Connect</p>
        <h2 className="text-3xl font-bold">Online play for LAN and couch games</h2>
        <p className="text-muted-foreground">{marketing.connectGames.length} games in our catalog only play over a local network or on one couch. PlayBound Connect puts them online: LAN-only games get a private network your whole party shares, and couch co-op games let friends play from home as controllers plugged into the host&apos;s PC. No port forwarding, no setup.</p>
      </div>
      <ConnectShowcase games={marketing.connectGames} />
      <Link href="/connect" className="inline-flex text-sm font-semibold text-primary hover:underline">How PlayBound Connect works →</Link>
    </section> : null}

    <section className="space-y-6">
      <div><h2 className="text-3xl font-bold">Every game you can host</h2><p className="text-muted-foreground">{games.length} games{editionCount ? ` and ${editionCount} extra editions` : ""} on always-on servers. Parties work with every multiplayer game in the catalog.</p></div>
      <HostingGameGrid games={games} art={artBySlug} />
    </section>

    <section className="space-y-6">
      <div><h2 className="text-3xl font-bold">Free parties, and what hosting adds</h2><p className="text-muted-foreground">Friends never need a subscription to join you.</p></div>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[34rem] text-sm">
          <thead><tr className="border-b border-border text-left"><th className="p-4 font-semibold">&nbsp;</th><th className="p-4 font-semibold">Free</th><th className="p-4 font-semibold text-primary">With PlayBound Hosting</th></tr></thead>
          <tbody>
            {([
              ["Parties for every multiplayer game", "Yes", "Yes"],
              ["Party size", `${marketing.freePartySize} players`, boost.enabled ? `Your slots, plus ${boost.seats} with Party Boost` : "Your slots"],
              ["Where party servers run", "Shared community hosting", "Your own private slots"],
              ["Always-on servers", "No", "Yes, as many as your slots allow"],
              ["World backups and restore", "No", "Yes, on supported games"],
              ["Admins", "No", "Up to 3"],
            ] as const).map(([label, free, paid]) => <tr key={label} className="border-b border-border last:border-0"><th scope="row" className="p-4 text-left font-medium">{label}</th><td className="p-4 text-muted-foreground">{free}</td><td className="p-4 font-medium">{paid}</td></tr>)}
          </tbody>
        </table>
      </div>
    </section>

    <section id="plans" className="space-y-6">
      <div><h2 className="text-3xl font-bold">Pick your slots</h2><p className="text-muted-foreground">Start small, change size any time. {region}.</p></div>
      <article className="grid gap-8 rounded-2xl border border-primary/50 bg-card p-5 sm:p-8 lg:grid-cols-2">
        <div>
          <Server className="mb-4 text-primary" aria-hidden />
          <h3 className="text-2xl font-bold">Basic</h3>
          <p className="mt-2 text-sm text-muted-foreground">Flexible game hosting for your group or community.</p>
          <ul className="mt-5 space-y-2 text-sm">{[...BASIC_FEATURES, ...(boost.enabled ? [`Party Boost: +${boost.seats} seats in any party you join`] : [])].map((feature) => <li key={feature} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{feature}</li>)}</ul>
        </div>
        <div className="space-y-4">
          <ul className="space-y-1 text-sm text-muted-foreground">
            {packages.slice(0, 3).map((p) => <li key={p.slots}><strong className="text-foreground">{p.slots} slots:</strong> {planExample(p.slots)}</li>)}
          </ul>
          <BasicSlotPicker packages={packages} available={basic.live && basic.tier.salesEnabled} region={region} regionKey={salesRegion?.key || ""} />
          <Link href="/hosting/basic" className="inline-flex text-sm font-semibold text-primary hover:underline">Full plan details →</Link>
        </div>
      </article>
    </section>

    <section className="rounded-2xl border border-border bg-card p-6 lg:p-8"><div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-bold">Where we host</h2><p className="mt-2 text-sm text-muted-foreground">Available hosting regions appear on this map as they come online. Choose the region closest to your players when you subscribe.</p></div><Link href="/hosting/servers" className="text-sm font-semibold text-primary hover:underline">Manage your servers →</Link></div><HostingRegionMap regions={basic.tier.regions} /></section>

    <section className="space-y-4">
      <h2 className="text-3xl font-bold">Questions</h2>
      <div className="divide-y divide-border rounded-2xl border border-border bg-card">
        {faq.map((item) => <details key={item.q} className="group p-5">
          <summary className="cursor-pointer list-none font-semibold marker:hidden">{item.q}<span className="float-right text-muted-foreground group-open:rotate-45 motion-safe:transition-transform" aria-hidden>+</span></summary>
          <p className="mt-2 text-sm text-muted-foreground">{item.a}</p>
        </details>)}
      </div>
    </section>

    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6"><div><h2 className="text-xl font-bold">Need a hand with your server?</h2><p className="mt-1 text-sm text-muted-foreground">Open a support request in PlayBound or join the dedicated-server support room on Discord.</p></div><div className="flex flex-wrap gap-3"><Link href="/hosting/servers" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-secondary">PlayBound support</Link><a href="/api/hosting/support/discord" target="_blank" rel="noopener noreferrer" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Discord support ↗</a></div></section>
  </main>;
}

function Stat({ value, label }: { value: number; label: string }) {
  return <div className="flex flex-col-reverse"><dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="text-3xl font-black tabular-nums">{value}</dd></div>;
}

/** Plain examples of what a plan size covers, so a number means a night. */
function planExample(slots: number): string {
  if (slots <= 4) return "a 4-player world running all week, or a 4-player party whenever you want.";
  if (slots <= 8) return "a 4-player world running all week, plus a 4-player party tonight.";
  if (slots <= 12) return "an 8-player server for your regulars, plus a 4-player party on the side.";
  return `a ${slots - 8}-player community server, plus an 8-player party when the group grows.`;
}
