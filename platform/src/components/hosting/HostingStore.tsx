import type { ReactNode } from "react";
import { HostingFlow } from "@/components/hosting/HostingFlow";
import { PanelTour } from "@/components/hosting/PanelTour";
import { JsonLd, faqSchema, graph } from "@/components/JsonLd";
import { mostPopularGameSlugs } from "@/lib/catalog";
import { hostingPlaces } from "@/lib/dedicatedHosting/hostingPlaces";
import { planQuestions } from "@/lib/dedicatedHosting/hostingPlan";
import { loadHostingInventory } from "@/lib/dedicatedHosting/inventory";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { helpHtml, questionsHtml } from "@/lib/dedicatedHosting/panelShowcase";
import { packageLineup } from "@/lib/dedicatedHosting/packageLineup";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import { rankedHostingGames } from "@/lib/dedicatedHosting/publicLineup";
import { loadPublicTier } from "@/lib/dedicatedHosting/publicTier";
import { BASIC_DEFAULTS, HOSTING_TIER_KEYS } from "@/lib/dedicatedHosting/tier";

/**
 * Everything someone without a plan sees, on /hosting and on My Servers. The
 * launcher's My Servers shows the same sections in the same order.
 */
export async function HostingStore({ servers = false, machines, children }: {
  /** Shown as My Servers, with the visitor's own machines and requests. */
  servers?: boolean;
  machines?: ReactNode;
  children?: ReactNode;
}) {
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
  const faq = (["arena", "forge", "orbit"] as const).map((option) => ({
    name: option[0].toUpperCase() + option.slice(1),
    items: planQuestions(option, { data: planner, boost: marketing.boost, name: option[0].toUpperCase() + option.slice(1) }),
  }));

  return <div data-hosting-store className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
    <JsonLd data={graph(faqSchema(faq.flatMap((group) => group.items.map(([q, a]) => ({ q, a })))))} />

    {servers ? <header className="space-y-2">
      <h1 className="text-3xl font-extrabold tracking-tight lg:text-4xl">My Servers</h1>
      <p className="text-lg text-muted-foreground">Your saved worlds, players, maps, and server controls.</p>
    </header> : <header className="space-y-2" data-hosting-extra>
      <h1 className="text-3xl font-extrabold tracking-tight lg:text-4xl">Where do you want to host your game?</h1>
      <p className="text-lg text-muted-foreground">Let PlayBound host with Arena, bring your own machine with Forge, or run a server in your Amazon Lightsail account with Orbit.</p>
    </header>}

    {machines}
    {sample && <p className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm"><strong>Local planner demo.</strong> Arena shows sample games, prices and sizes. No purchases or servers will be created.</p>}
    <HostingFlow data={planner} places={places} demo={sample} popular={ranked} boost={marketing.boost}
      partyGames={marketing.partyGames.map(({ slug, title, coverImage, origin }) => ({ slug, title, cover: coverImage, origin }))} />

    <div data-hosting-extra><PanelTour data={planner} /></div>
    <div data-hosting-extra dangerouslySetInnerHTML={{ __html: questionsHtml(faq) }} />
    <div dangerouslySetInnerHTML={{ __html: helpHtml({ discord: "/api/hosting/support/discord", ...(servers ? {} : { servers: "/hosting/servers" }) }) }} />
    {children}
  </div>;
}
