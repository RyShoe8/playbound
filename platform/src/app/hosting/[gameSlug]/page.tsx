import { getServerSettingProfile, CONTROL_FEATURE_LABELS } from "@/lib/serverControl/settings";
import { JsonLd, breadcrumbSchema, graph } from "@/components/JsonLd";
import { plannerData, type PlannerData } from "@/lib/dedicatedHosting/plannerData";
import { HostingFlow } from "@/components/hosting/HostingFlow";
import { hostingPlaces } from "@/lib/dedicatedHosting/hostingPlaces";

import { hostingChoices } from "@/lib/dedicatedHosting/publicLineup";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Network, Server, Users } from "@/components/icons";
import { CrewMark } from "@/components/hosting/CrewMark";
import { GameArt } from "@/components/GameArt";
import { canUseDedicated } from "@/lib/multiplayer/hostModes";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { hostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import { HostingGameTile } from "@/components/hosting/HostingGameTile";
import { pageMetadata } from "@/lib/seo";
import { getGame } from "@/lib/catalog";
import { allowedSlotSizes, type HostingTierKey } from "@/lib/dedicatedHosting/tier";
import { hostingPageSlugs, packageLineup } from "@/lib/dedicatedHosting/packageLineup";
import { loadPublicTier } from "@/lib/dedicatedHosting/publicTier";
import {HostingEditions} from "@/components/hosting/HostingEditions";
import { CopyPoints, CopyQuestions } from "@/components/hosting/HostingCopy";
import { GAME_HOSTING_COPY } from "@/lib/dedicatedHosting/hostingCopy";

type Props = { params: Promise<{ gameSlug: string }> };

const TIER_KEYS: HostingTierKey[] = ["basic", "pro", "extreme"];
const planName = (key: HostingTierKey) => key === "basic" ? "Basic" : key === "pro" ? "Pro" : "Extreme";

/** One page per game included in a hosting tier. */
export async function generateStaticParams() {
  return (await hostingPageSlugs()).map(gameSlug => ({ gameSlug }));
}

async function load(gameSlug: string) {
  const plans = await Promise.all(TIER_KEYS.map((key) => loadPublicTier(key)));
  const lineups = await Promise.all(plans.map(({tier, live}) => packageLineup(tier, live)));
  const listed = lineups.findIndex(games => games.some(game => game.gameSlug === gameSlug));
  const planner=await plannerData();
  const profiles=planner.games.filter(g=>g.slug===gameSlug);
  if(planner.online && !profiles.length)return null;
  const index=planner.online?lineups.findIndex((games,i)=>games.some(g=>g.gameSlug===gameSlug)&&planner.plans.some(p=>p.tier===TIER_KEYS[i]&&profiles.some(g=>p.sizes[g.key]))):listed;
  if (index < 0 && !profiles.length) return null;
  if(index<0){
    return {guide:true as const,title:profiles[0].title,profiles,planner,plans};
  }
  const tierKey = TIER_KEYS[index];
  const { tier } = plans[index];
  const original = lineups[index].find((entry) => entry.gameSlug === gameSlug)!;
  const options=original.options?.filter(o=>profiles.some(p=>p.edition===o.slug));
  const game=planner.online && options?.length ? {...original,options,hasBase:options.some(o=>!o.slug),editions:options.map(o=>o.slug).filter(Boolean)} : original;
  const catalog = await getGame(gameSlug).catch(() => undefined);
  const sizes = game.options?.length ? [...new Set(game.options.flatMap(o => Array.from({length:o.max - o.min + 1}, (_,i) => o.min+i)))].sort((a,b)=>a-b) : [
    ...new Set(
      tier.games
        .filter((g) => g.profileKey.startsWith(`${gameSlug}:`) && g.enabled !== false && g.newServerCreationEnabled !== false)
        .flatMap((g) => allowedSlotSizes(tier, g, tier.maxSlotsSold, catalog?.maxPlayers))
    ),
  ].sort((a, b) => a - b);
  const cheapest = [...tier.packages].filter((p) => p.enabled !== false && p.stripePriceId && p.slots >= (sizes[0] ?? 1)).sort((a, b) => a.priceCents - b.priceCents)[0];
  return { guide:false as const,planner,plans,profiles,tier, tierKey, game, sizes, catalog, cheapest, lineup: lineups[index] };
}

async function Flow({ planner, plans, slug }: { planner: PlannerData; plans: Awaited<ReturnType<typeof loadPublicTier>>[]; slug: string }) {
  const { partyGames, boost } = await loadHostingMarketing();
  return <HostingFlow data={planner} slug={slug} places={hostingPlaces(plans, planner.plans)} boost={boost}
    partyGames={partyGames.map(({ slug, title, coverImage, origin }) => ({ slug, title, cover: coverImage, origin }))} />;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { gameSlug } = await params;
  const data = await load(gameSlug);
  if (!data) return { title: "Not Found" };
  const title=data.guide?data.title:data.game.title;
  return pageMetadata({
    title: `${title} Server Hosting`,
    description: GAME_HOSTING_COPY[gameSlug]?.description ?? `Explore ${title} dedicated server support, compatible editions, hardware estimates and current hosting availability on PlayBound.`,

    path: `/hosting/${gameSlug}`,
  });
}

export default async function GameHostingPage({ params }: Props) {
  const { gameSlug } = await params;
  const data = await load(gameSlug);
  if (!data) notFound();
  if(data.guide){
    const catalog=await getGame(gameSlug).catch(()=>null);
    const copy=GAME_HOSTING_COPY[gameSlug];
    return <main className="space-y-8 px-4 py-10 lg:px-8">
      <Link className="text-primary" href="/hosting">← Hosting</Link>
      <section className="grid gap-6 rounded-2xl border border-border bg-card p-6 md:grid-cols-[1fr_35%]">
        <div className="space-y-4"><h1 className="text-4xl font-bold">{data.title} server hosting</h1>
        {copy ? <p>{copy.intro}</p> : catalog?.tagline && <p>{catalog.tagline}</p>}
        <p>Dedicated server support · {data.profiles.map(p=>p.name).join(", ")}</p>
        <p className="text-muted-foreground">No Arena packages are currently available for this game. Check server details for other hosting options.</p>
        <Link className="inline-flex text-primary" href={`/games/${gameSlug}`}>View {data.title} →</Link></div>
        {catalog && <GameArt game={catalog} className="aspect-video w-full rounded-xl" showTitle={false}/>}
      </section>
      <HostingEditions profiles={data.profiles} planner={data.planner}/>
      <Flow planner={data.planner} plans={data.plans} slug={gameSlug}/>
      {copy && <><CopyPoints heading={copy.heading} points={copy.points}/><CopyQuestions heading={`${data.title} server questions`} questions={copy.questions} read={copy.read}/></>}
    </main>
  }
  const { tier, tierKey, game, sizes, catalog, cheapest } = data;
  const profile = getServerSettingProfile(gameSlug, game.hasBase === false ? game.editions[0] : undefined);
  const live = Boolean(profile?.controlChannel);
  const controls = [
    ...new Set((profile?.settings ?? []).map((s) => s.feature).filter((f): f is NonNullable<typeof f> => Boolean(f) && f !== "slots")),
  ].map((f) => CONTROL_FEATURE_LABELS[f]);
  const others = data.lineup.filter((g) => g.gameSlug !== gameSlug);
  const exampleSize = sizes.find(n => n >= 4) ?? sizes.at(-1) ?? 4;

  const marketing = await loadHostingMarketing();
  const connect = marketing.connectGames.find((g) => g.slug === gameSlug) || null;
  const boost = marketing.boost;
  const canyon = gameSlug === "renegade-x";
  const automaticRoom = canUseDedicated(gameSlug, game.hasBase === false ? game.editions[0] : undefined);

  const copy = GAME_HOSTING_COPY[gameSlug];
  const picked = (copy?.related ?? []).flatMap((slug) => others.find((g) => g.gameSlug === slug) ?? []);
  const related = [...picked, ...others.filter((g) => !picked.includes(g))].slice(0, 5);
  const art = await hostingGameArt([gameSlug, ...related.map((g) => g.gameSlug)]);
  const heroArt = art[gameSlug];
  const ways = [
    // A page with its own text says what the server does in its own words.
    ...(copy ? [] : [{ icon: Server, title: "Always-on server", text: canyon ? "Host a match on CNC-Canyon. Start or stop the room from My Servers and share its address with your players." : `A ${game.title} server that runs all week on your slots, with backups, settings and admin tools.` }]),
    { icon: Users, title: "Play with your party", text: automaticRoom ? `Start a ${game.title} party on your spare slots. It runs while you play and hands the slots back when you're done.` : `Invite your party to your ${game.title} server. Share the server address with your group so everyone joins the same match.` },
    ...(boost.enabled ? [{ icon: CrewMark, title: "Bring your Crew", text: `Invite up to ${boost.seats} more friends to your ${game.title} party when the game and community pool have room.` }] : []),

  ];

  return (
    <div className="mx-auto max-w-5xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
      <JsonLd data={graph(breadcrumbSchema([
        { name: "Home", path: "/" }, { name: "Server hosting", path: "/hosting" },
        { name: game.title, path: `/hosting/${gameSlug}` },
      ]))} />
      <section className="relative overflow-hidden rounded-3xl border border-border bg-card">
        <div className="absolute inset-0" aria-hidden>
          <GameArt game={{ art: heroArt?.art || { from: "#1e293b", to: "#0f172a", icon: "Gamepad2" }, coverImage: heroArt?.coverImage || catalog?.coverImage, title: game.title, status: "published" }} showTitle={false} iconSize="lg" className="h-full w-full" />
          <div className="absolute inset-0 bg-gradient-to-r from-card via-card/85 to-card/30" />
        </div>
        <div className="relative max-w-2xl space-y-4 p-8 sm:p-12">
          <p className="text-sm font-semibold tracking-wide text-primary uppercase">Included with PlayBound Hosting {planName(tierKey)}</p>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">{game.title} Server Hosting</h1>
          <p className="text-lg text-muted-foreground">
            {copy?.intro ?? `Choose a server size for ${game.title}. Stop the server when you’re done to free the slots for another game.`}
          </p>
          {game.gameSlug === "unfortunate-spacemen" && (
            <p className="text-sm">Each server needs a unique <a className="underline" href="https://steamcommunity.com/dev/managegameservers" target="_blank" rel="noopener noreferrer">Steam game server login token</a>. Use app ID 408900 and enter the token in My Servers during setup.</p>
          )}
          {canyon ? (
            <p className="text-sm font-medium">Base game only. Host CNC-Canyon for {sizes[0]} to {sizes.at(-1)} players in US Central. Use direct IP to join. Custom maps, mods and remote console commands are unavailable.</p>
          ) : catalog?.tagline && !copy ? <p className="text-sm text-muted-foreground">{catalog.tagline}</p> : null}
          {connect ? (
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-500">
              <Network className="size-3.5" aria-hidden /> {connect.origin === "lan" ? "LAN-only game" : "Couch co-op game"} · online with PlayBound Connect
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href={`/hosting/${tierKey}`} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
              {tierKey === "basic" && cheapest ? `See Basic · from $${(cheapest.priceCents / 100).toFixed(2)}/month` : `Explore ${planName(tierKey)} plan`}
            </Link>
            <Link href="/hosting#party-games" className="rounded-lg border border-border bg-card/70 px-4 py-2 text-sm font-semibold hover:bg-secondary">Browse party games</Link>
            {catalog ? <Link href={`/games/${gameSlug}`} className="rounded-lg border border-border bg-card/70 px-4 py-2 text-sm font-medium hover:bg-secondary">
              About {game.title}
            </Link> : null}
          </div>
        </div>
      </section>


      <HostingEditions profiles={data.profiles} planner={data.planner}/>
      <Flow planner={data.planner} plans={data.plans} slug={gameSlug}/>
      {copy ? <CopyPoints heading={copy.heading} points={copy.points} /> : null}
      <section className="space-y-4">
        <h2 className="text-2xl font-bold">{copy ? `${game.title} parties on your plan` : `Hosting options for ${game.title}`}</h2>
        <div className={`grid gap-4 ${ways.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
          {ways.map(({ icon: Icon, title, text }) => (
            <article key={title} className="rounded-2xl border border-border bg-card p-5">
              <Icon className="size-5 text-primary" aria-hidden />
              <h3 className="mt-3 font-bold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-primary/40 bg-gradient-to-br from-primary/10 to-card p-6">
        <h2 className="text-lg font-bold">How many slots for {copy ? game.title : "your group"}?</h2>
        {copy ? <p className="mt-2 text-sm">{copy.size}</p> : null}
        <p className="mt-2 text-sm text-muted-foreground">
          A {exampleSize}-player dedicated server uses {exampleSize} rental slots while running. Stopping it returns those slots to your plan.
          {boost.enabled && " Crew uses shared community slots. Your rented server keeps the same player limit."}
        </p>
      </section>

      <section className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">Your {game.title} server</h2>
          <ul className="space-y-2 text-sm">
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {sizes.length === 1 ? `Fixed at ${sizes[0]} player slots` : `Choose ${sizes[0] || 1}–${sizes.at(-1) || tier.maxSlotsSold} player slots, depending on your plan`}</li>
            {game.editions.length ? (
              <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> Server options · {hostingChoices(game).join(", ")}</li>
            ) : null}
            {controls.length ? (
              <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> Settings you can change: {controls.join(", ")}</li>
            ) : null}
            {live ? (
              <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> Live server controls for supported commands</li>
            ) : null}
            {profile?.maps ? (
              <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> Change maps{profile.maps.rotation ? " and set a rotation" : ""} while people play</li>
            ) : null}
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {canyon ? "Invite friends using your server IP and port" : "Listed in PlayBound Multiplayer with one-click join"}</li>

            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> Up to 3 admins on your plan</li>
          </ul>
        </div>
        <div className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">How slots work</h2>
          <p className="text-sm text-muted-foreground">
            {`A plan is a pool of player slots. A ${exampleSize}-player ${game.title} server uses ${exampleSize} of them while it runs, and none while it's stopped. A party on your plan holds its slots only while it runs. Run several at once, or switch the same slots to a different game with no charge for switching.`}
          </p>
          <p className="text-sm text-muted-foreground">Friends never need a subscription to join you.</p>
        </div>
      </section>

      {copy ? <CopyQuestions heading={`${game.title} server questions`} questions={copy.questions} read={copy.read} /> : null}

      {related.length ? (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">More games to host</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {related.map((g) => <HostingGameTile key={g.gameSlug} game={g} art={art[g.gameSlug]} />)}
          </div>
          {others.length > related.length ? (
            <Link href="/hosting" className="inline-flex text-sm font-semibold text-primary hover:underline">See all {others.length + 1} hostable games</Link>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
