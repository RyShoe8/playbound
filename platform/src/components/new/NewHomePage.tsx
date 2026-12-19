import {HomeActivity,GameNightRail} from "./HomeActivity";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { listGamesNewestFirst } from "@/lib/catalog";
import { weeklyPopular } from "@/lib/weeklyPopular";
import { toHomeCardGame } from "@/lib/discoverListing";
import { listMods } from "@/lib/mods";
import { listPublicEvents } from "@/lib/events/service";
import { getCatalogLiveStats, playingNowBySlug } from "@/lib/liveActivity";
import { listEditionsForGames } from "@/lib/editions";
import { summarizeCatalogEnhancements } from "@/lib/launcherEnhancements";
import { activatableControlProfileCoverage } from "@/lib/controlProfiles/service";
import { NewHomeEditions } from "@/components/new/NewHomeEditions";
import { hasLinkedLauncher } from "@/lib/library";
import { FreeGamesSection, FreeGamesSectionFallback } from "@/components/FreeGamesSection";
import { FeaturedModsRow } from "@/components/access/FeaturedModsRow";
import { HomePlayTogether } from "./HomePlayTogether";
import { PlayTogetherPanel } from "./PlayTogetherPanel";
import Image from "next/image";

const FRIEND_VIEW_IMAGE = { width: 808, height: 1180 };
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { gameRequiresPurchase } from "@/lib/access/resolver";
import { EventCard } from "@/components/events/EventCard";
import { NewHomeFeature, NewHomeGames, NewHomeHeading } from "@/components/new/NewHomeCatalog";


export default async function NewHomePage() {
  await connection();
  const [games, popular, mods, events, stats, session] = await Promise.all([
    listGamesNewestFirst(), weeklyPopular(), listMods({ view: "card" }),
    listPublicEvents({ limit: 7 }), getCatalogLiveStats().catch(() => null), getServerSession(authOptions),
  ]);
  const launcherLinked = session?.user?.id ? await hasLinkedLauncher(session.user.id) : false;
  const bySlug = new Map(games.map(game => [game.slug, game]));
  const [editionsByGame, controlCoverage] = await Promise.all([
    listEditionsForGames(games),
    activatableControlProfileCoverage().catch(() => ({})),
  ]);
  // The launcher's per-game extras, biggest first, for the "Only on PlayBound" panel.
  const enhancements = summarizeCatalogEnhancements(games, editionsByGame, controlCoverage, 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const newestEditions = games.flatMap(game => (editionsByGame.get(game.slug) || [])
    .filter(edition => edition.createdAt && !edition.id.startsWith("seed:"))
    .map(edition => ({ game, edition })))
    .sort((a, b) => Date.parse(b.edition.createdAt!) - Date.parse(a.edition.createdAt!)).slice(0, 24)
    .map(({ game, edition }) => ({
      game: toHomeCardGame(game),
      edition: {
        id: edition.id, slug: edition.slug, virtual: edition.virtual, name: edition.name, shortDescription: edition.shortDescription,
        platforms: edition.platforms, branding: { heroImage: edition.branding.heroImage, logo: edition.branding.logo },
      },
    }));
  // Keep publication order: latest released on PlayBound, not original release year.
  const released = games.filter(game => game.releaseYear <= new Date().getFullYear());
  /*
   * The client filters these by Discovery and Compatibility and shows four, so
   * it needs a deep-enough slice of the newest games, not the whole catalog.
   * Sending every released game twice made the home page's payload ~1.1MB.
   */
  const newestForClient = released.slice(0, 80).map(toHomeCardGame);
  const nextNight = events.find(event => event.eventType === "game_night");
  const modCandidates = [...mods].sort((a, b) => (Date.parse(b.createdAt || "") || 0) - (Date.parse(a.createdAt || "") || 0)).slice(0, 24).map(mod => {
    const base = bySlug.get(mod.baseGameSlug);
    return { mod, baseGame: base ? { slug: base.slug, title: base.title, coverImage: base.coverImage, platforms: base.platforms, browserPlayable: base.browserPlayable, steamDeck: base.steamDeck } : null };
  });
  const counts = stats ? playingNowBySlug(stats) : {};
  return <HomeActivity><div className="new-home new-page">
    <NewHomeHeading />
    <div className="new-home-layout">
      <div className="new-main-stack">
        <NewHomeFeature games={newestForClient} />
        <GameNightRail games={released.filter(g=>counts[g.slug]||session?.user).map(g=>({title:g.title,slug:g.slug,art:g.coverImage,genres:g.genres,platforms:g.platforms,browserPlayable:g.browserPlayable,steamDeck:g.steamDeck,party:supportsMultiplayer(g),count:counts[g.slug]||0}))} />
        <NewHomeEditions title="Most Popular · Last 14 Days" candidates={popular.map(({ game, edition }) => ({
          game: toHomeCardGame(game),
          edition: edition ? { id: edition.id, slug: edition.slug, virtual: edition.virtual, name: edition.name, shortDescription: edition.shortDescription, platforms: edition.platforms, branding: {heroImage: edition.branding.heroImage, logo: edition.branding.logo} }
            : { id: game.slug, slug: "", virtual: true, name: game.title, shortDescription: game.tagline || "", platforms: game.platforms, branding: {} },
        }))} />
        <section className="new-home-event"><div className="new-section-heading"><h2>Next game night</h2><Link href="/events">Full schedule →</Link></div>{nextNight ? <EventCard event={nextNight} gameTitle={nextNight.gameSlug ? bySlug.get(nextNight.gameSlug)?.title : null} /> : <div className="new-panel new-pad"><h3>Make the next game night happen</h3><p>Gather your friends around a game you love.</p><Link className="new-button primary" href="/events/create">Create event</Link></div>}</section>
        <Suspense fallback={<FreeGamesSectionFallback />}><FreeGamesSection diversifyStores /></Suspense>
        <NewHomeGames games={newestForClient} title="Newest Games" counts={counts} />
        <NewHomeEditions candidates={newestEditions} />
        <FeaturedModsRow candidates={modCandidates} limit={8} title="Newest Mods" grid />
      </div>
      <aside className="new-home-rail">
        {session?.user ? <HomePlayTogether games={games.filter(supportsMultiplayer).map(g => ({ slug:g.slug, title:g.title, genres:g.genres || [], free:g.launchMethods.includes("install") && !gameRequiresPurchase(g.access) }))} /> : <PlayTogetherPanel><p>Find players who are free and invite them to play.</p><div className="home-play-actions"><Link className="new-button" href="/multiplayer?startParty=1">Start a Party</Link><Link className="new-button primary" href="/login?callbackUrl=/">Sign in to share availability</Link></div></PlayTogetherPanel>}
        <section className="new-panel new-pad friend-view-cta"><p className="friend-view-eyebrow">Friend View</p><h2>Your friends, on top of any game</h2><Image src="/brand/friend-view.png" alt="The Friend View window, showing friends online, the next friend free to play, and an Invite button" width={FRIEND_VIEW_IMAGE.width} height={FRIEND_VIEW_IMAGE.height} sizes="320px" /><p>Shrink PlayBound to a small window that floats over whatever you&apos;re playing. See who&apos;s free and send an invite without alt-tabbing.</p>{launcherLinked ? <a className="new-button primary" href="playbound://friend-size">Try Friend View</a> : <Link className="new-button primary" href="/launcher">Get the free launcher</Link>}<small>{launcherLinked ? "Or press Ctrl+P in any game." : "Then try Friend View in your next game."}</small></section>
        {enhancements.length > 0 ? <section className="new-panel new-pad"><p className="friend-view-eyebrow">Only on PlayBound</p><h2>Games run better in the launcher</h2><ul className="mt-2 space-y-1.5 text-sm">{enhancements.map(e => <li key={e.key} className="flex justify-between gap-3"><span>{e.title}</span><span className="font-bold whitespace-nowrap">{e.count} games</span></li>)}</ul><p className="mt-2 text-xs text-muted-foreground">Each game page shows exactly what it gets.</p><Link className="new-button primary mt-3" href="/launcher#enhancements">See what it adds</Link></section> : null}
        <section className="new-panel new-pad"><h2>Discover more</h2><nav className="new-rail-links"><Link href="/collections">Curated collections →</Link><Link href="/deals">Free games & deals →</Link><Link href="/weekly">Weekly newsletter →</Link><Link href="/multiplayer">Community servers →</Link></nav></section>
      </aside>
    </div>
  </div></HomeActivity>;
}
