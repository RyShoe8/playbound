import { JsonLd, breadcrumbSchema, graph } from "@/components/JsonLd";
import { PlanLinks } from "@/components/hosting/PlanLinks";
import { PanelTour } from "@/components/hosting/PanelTour";
import { PackageScope } from "@/components/hosting/PackageScope";
import Link from "next/link";
import { Check, Gamepad2, Server, SlidersHorizontal, Users } from "@/components/icons";
import { BasicSlotPicker } from "./BasicSlotPicker";
import { HostingCatalogs } from "./HostingCatalogs";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { HostingRegionMap } from "./HostingRegionMap";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { hostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import { loadHostingInventory } from "@/lib/dedicatedHosting/inventory";
import { addedOptions, lineupCounts, rankedHostingGames } from "@/lib/dedicatedHosting/publicLineup";
import { packageLineup } from "@/lib/dedicatedHosting/packageLineup";
import { loadPublicTier } from "@/lib/dedicatedHosting/publicTier";
import { lowerHostingTiers, type HostingTierKey } from "@/lib/dedicatedHosting/tier";
import { GAME_HOSTING_COPY, PLAN_COPY } from "@/lib/dedicatedHosting/hostingCopy";
import { CopyPoints, CopyQuestions } from "./HostingCopy";
import { PlanAdds } from "./PlanAdds";

const FEATURES = [
  "Switch games without buying another plan",
  "Split one slot pool across several games and servers",
  "Keep settings with automatic server-configuration backups",
  "Back up and restore saved worlds for supported games",
  "Manage maps, mods and players from PlayBound",
  "Feature public servers on PlayBound.club with one-click joining",
  "Invite trusted PlayBound members to help manage servers",
  "Bring servers into parties and events",
  "Get help through PlayBound or the dedicated-server Discord room",
];

export async function HostingTierDetails({ tierKey }: { tierKey: HostingTierKey }) {
  const [{ tier, live }, inventory, popular, marketing] = await Promise.all([
    loadPublicTier(tierKey), loadHostingInventory(), mostPopularGameSlugs(1000).catch(() => [] as string[]), loadHostingMarketing(),
  ]);
  const name = tierKey === "basic" ? "Basic" : tierKey === "pro" ? "Pro" : "Extreme";
  const games = rankedHostingGames(await packageLineup(tier, live), inventory, popular);
  const copy = PLAN_COPY[tierKey];
  // Basic has no plan below it, so it leads with the games that have a full page of their own.
  const below = lowerHostingTiers(tierKey).at(-1);
  const lower = below ? await loadPublicTier(below) : null;
  const standout = lower
    ? addedOptions(games, await packageLineup(lower.tier, lower.live))
    : games.filter((game) => GAME_HOSTING_COPY[game.gameSlug]).slice(0, 12);
  const artBySlug = await hostingGameArt(games.map((game) => game.gameSlug));
  const packages = [...tier.packages].filter((pkg) => pkg.enabled !== false).sort((a, b) => a.order - b.order);
  const salesRegion = tier.regions.find((entry) => entry.salesEnabled);
  const region = salesRegion?.label || "Regions pending";
  const { gameCount, serverChoiceCount: options } = lineupCounts(games);

  return <PackageScope><div className="w-full space-y-12 px-4 py-10 sm:px-6 lg:px-8">
    <JsonLd data={graph(breadcrumbSchema([
      { name: "Home", path: "/" }, { name: "Server hosting", path: "/hosting" },
      { name, path: `/hosting/${tierKey}` },
    ]))} />
    <PlanLinks current={tierKey} />
    <Link href="/hosting" className="text-sm font-semibold text-primary hover:underline">← All hosting plans</Link>
    <header className="relative overflow-hidden rounded-3xl border border-primary/30 bg-card p-7 sm:p-10">
      <div className="absolute -right-12 -top-12 size-64 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />
      <div className="relative max-w-3xl space-y-4">
        <p className="text-sm font-bold uppercase tracking-widest text-primary">PlayBound Arena · {name}</p>
        <h1 className="text-4xl font-extrabold sm:text-5xl">{copy.h1}</h1>

        <p className="text-lg text-muted-foreground">{copy.intro}</p>
        <p className="text-sm text-muted-foreground">Dedicated servers, one for every eight slots, rounded up. {tier.salesEnabled ? "" : "Sales are currently closed."}</p>
        <p className="text-sm font-semibold"><a href="#dedicated-games" className="hover:underline">{gameCount} games · {options} server options</a> · <a href="#party-games" className="text-primary hover:underline">{marketing.partyGameCount} party games{marketing.boost.enabled && " with Party Boost"}</a></p>
      </div>
    </header>

    <section className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.6fr)]">
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h2 className="text-2xl font-bold">What’s included</h2>
        <ul className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">{FEATURES.map((feature) => <li key={feature} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{feature}</li>)}</ul>
        <p className="mt-6 text-sm text-muted-foreground">Games without an enforceable player cap use slots to reserve server capacity. Those servers stop after 30 minutes of confirmed inactivity.</p>
      </div>
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h2 id="plans" className="text-2xl font-bold">Plan and slots</h2>
        <div className="mt-4"><BasicSlotPicker regions={tier.regions.filter(r=>r.salesEnabled).map(({key,label})=>({key,label}))} packages={packages} tier={tierKey} available={live && tier.salesEnabled && !!salesRegion} region={region} regionKey={salesRegion?.key || ""} /></div>
        <p className="mt-3 text-sm">{tier.maxSavedServers} saved servers · {tier.backupRetention} backups per server · {tier.cancellationRetentionDays} days of retention after cancellation</p>
        <Link href="/hosting/servers" className="mt-5 inline-block text-sm font-semibold text-primary hover:underline">Manage my servers →</Link>
      </div>
    </section>

    <section className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h2 className="text-2xl font-bold">Hosting that moves with your group</h2>
        <div className="mt-6 space-y-5">
          <div className="flex gap-3"><Server className="size-5 shrink-0 text-primary" /><p className="text-sm">Run several servers from one plan, move your slots between them, and switch supported games without rebuilding your subscription.</p></div>
          <div className="flex gap-3"><Users className="size-5 shrink-0 text-primary" /><p className="text-sm">Choose public, private or friends-only access. Invite other PlayBound members to help administer your servers.</p></div>
          <div className="flex gap-3"><Gamepad2 className="size-5 shrink-0 text-primary" /><p className="text-sm">Bring a server into a party or event so your group has one place to meet and join.</p></div>
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="flex items-center gap-3"><SlidersHorizontal className="size-5 text-primary" /><h2 className="text-2xl font-bold">The in-game overlay</h2></div>
        <p className="mt-4 text-sm text-muted-foreground">Press Ctrl+P on Windows or Linux, or Command+P on Mac, to open PlayBound’s shared overlay while you play. Its Server tab shows the controls your game supports; changes tell you whether they apply live, next round, or after a restart.</p>
        <a href="#panel-tour" className="mt-4 block text-primary">Try the control panel →</a>
      </div>
    </section>

    <CopyPoints heading={copy.heading} points={copy.points} />
    <PlanAdds heading={copy.addsHeading} text={copy.addsText} games={standout} art={artBySlug} />
    <CopyQuestions heading={`Questions about ${name}`} questions={copy.questions} />

    <PanelTour />
    <HostingCatalogs packages={packages} plan={name} games={games} art={artBySlug} partyGames={marketing.partyGames} boost={marketing.boost} />

    <section className="rounded-2xl border border-border bg-card p-6 sm:p-8"><h2 className="text-2xl font-bold">Where we host</h2><p className="mt-2 text-sm text-muted-foreground">Regions update as PlayBound brings them online.</p><HostingRegionMap regions={tier.regions} /></section>
  </div></PackageScope>;
}
