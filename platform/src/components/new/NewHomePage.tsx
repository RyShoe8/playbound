import { experienceRollout } from "@/lib/experienceRollout";
import { NavIcon } from "@/components/shell/NavIcon";
import { launcherScheme } from "@/lib/preview";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { listGamesNewestFirst } from "@/lib/catalog";
import { weeklyRanks, resolvePopular } from "@/lib/weeklyPopular";
import { toHomeCardGame } from "@/lib/discoverListing";
import { listMods, toModCard } from "@/lib/mods";
import { homeShelves, popularHomeEntries } from "@/lib/homeShelves";
import { gameAccessTiers } from "@/lib/access/tiers";
import { recentHomeGames } from "@/lib/recentHomeGames";
import { HomeFeature } from "./HomeFeature";
import { listPublicEvents } from "@/lib/events/service";
import { getCatalogLiveStats, playingNowBySlug } from "@/lib/liveActivity";
import { catalogFeatures } from "@/lib/catalogFeatures";
import { editionIdentifier } from "@/lib/editionIdentifier";
import { NewHomeEditions } from "@/components/new/NewHomeEditions";
import { hasLinkedLauncher } from "@/lib/library";
import { FreeGamesSection, FreeGamesSectionFallback } from "@/components/FreeGamesSection";
import { FeaturedModsRow } from "@/components/access/FeaturedModsRow";
import { HomePlayTogether } from "./HomePlayTogether";
import { PlayTogetherPanel } from "./PlayTogetherPanel";
import { gameRequiresPurchase } from "@/lib/access/resolver";
import { EventCard } from "@/components/events/EventCard";
import { NewHomeGames, NewHomeHeading } from "@/components/new/NewHomeCatalog";


export default async function NewHomePage() {
  await connection();
  const [{ gamesWithParty: games, editionsByGame, enhancements: features }, ranks, mods, events, stats,
    { session, launcherLinked, recent }, tiers] = await Promise.all([
    listGamesNewestFirst().then(catalogFeatures),
    weeklyRanks(),
    listMods({ view: "card" }),
    listPublicEvents({ limit: 7 }),
    getCatalogLiveStats().catch(() => null),
    getServerSession(authOptions).then(async session => {
      const userId = session?.user?.id;
      const [launcherLinked, recent] = await Promise.all([
        userId ? hasLinkedLauncher(userId) : false,
        userId ? recentHomeGames(userId).catch(() => []) : [],
      ]);
      return { session, launcherLinked, recent };
    }),
    gameAccessTiers(),
  ]);
  const { editions, mods: additions, bySlug } = homeShelves(games, editionsByGame, mods, tiers);
  const popular = resolvePopular(ranks, bySlug, editionsByGame);
  const enhancements = features
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const newestEditions = editions.map(({ game, item: edition }) => ({
      game: toHomeCardGame(game),
      edition: {
        linkedArt: edition.linkedArt, id: edition.id, slug: edition.slug, virtual: edition.virtual, name: edition.name, shortLabel: editionIdentifier(edition), shortDescription: edition.shortDescription, releaseYear: edition.releaseYear, features: edition.features,
        platforms: edition.platforms, branding: { heroImage: edition.branding.heroImage, logo: edition.branding.logo },
      },
    }));
  // Keep publication order: latest released on PlayBound, not original release year.
  const released = games.filter(game => game.releaseYear <= new Date().getFullYear());
  /*
   * The client filters these by Discovery and Compatibility and shows twelve, so
   * it needs a deep-enough slice of the newest games, not the whole catalog.
   * Sending every released game twice made the home page's payload ~1.1MB.
   */
  const newestForClient = released.slice(0, 80).map(toHomeCardGame);
  const upcoming = events.find(event => event.eventType === "tournament" || event.eventType === "campaign");
  const modCandidates = additions.map(({ item, game }) => ({
    mod: toModCard(item), baseGame: { slug: game.slug, title: game.title, coverImage: game.coverImage,
      platforms: game.platforms, browserPlayable: game.browserPlayable, steamDeck: game.steamDeck },
  }));
  const resume = recent.flatMap(({ gameSlug, editionSlug }) => {
    const game = bySlug.get(gameSlug);
    if (!game) return [];
    const edition = editionSlug && editionsByGame.get(gameSlug)?.find(e => e.slug === editionSlug &&
      e.status === "active" && e.visibility === "public");
    if (editionSlug && !edition) return [];
    const base = editionsByGame.get(gameSlug)?.find(e=>e.slug==="official" && e.visibility==="public" && e.status==="active");
    const wide = (edition || base)?.branding;
    return [{ slug: gameSlug, title: game.title, editionSlug, editionName: edition ? edition.name : "",
      wide: experienceRollout().wideArt ? [edition ? edition.linkedArt?.wide : game.linkedArt?.wide,wide?.heroImage,wide?.screenshots?.[0],game.screenshots?.[0],game.coverImage].filter((src):src is string=>!!src) : undefined,
      cover: (edition && edition.branding.heroImage) || game.coverImage || "", tagline: game.tagline,
      platforms: (edition && edition.platforms?.length ? edition.platforms : game.platforms) }];
  }).slice(0, 9);
  const counts = stats ? playingNowBySlug(stats) : {};
  return <div className="new-home new-page">
    <NewHomeHeading username={session?.user?.username || session?.user?.name} />
    <HomeFeature games={newestForClient} resume={resume}>
        {session?.user ? <HomePlayTogether key={session.user.id} viewerId={session.user.id} games={games.filter(g => g.partyLaunchable).map(g => ({ slug:g.slug, title:g.title, genres:g.genres || [], free:g.launchMethods.includes("install") && !gameRequiresPurchase(g.access) }))} /> : <PlayTogetherPanel><p>Find friends who are free and invite them to play.</p><div className="home-play-actions"><Link className="new-button" href="/multiplayer?startParty=1">Start a Party</Link><Link className="new-button primary" href="/login?callbackUrl=/">Sign in to share availability</Link></div></PlayTogetherPanel>}
    </HomeFeature>
    <div className="new-home-layout">
      <div className="new-main-stack">
        <NewHomeEditions title="Most Popular" candidates={popularHomeEntries(popular).map(({ game, edition }) => ({
          game: toHomeCardGame(game),
          edition: edition ? { id: edition.id, slug: edition.slug, virtual: edition.virtual, name: edition.name, shortLabel: editionIdentifier(edition), shortDescription: edition.shortDescription, releaseYear: edition.releaseYear, features: edition.features, platforms: edition.platforms, branding: {heroImage: edition.branding.heroImage, logo: edition.branding.logo} }
            : { id: game.slug, slug: "", virtual: true, name: game.title, shortDescription: game.tagline || "", features: game.features, platforms: game.platforms, branding: {} },
        }))} />
        <section className="new-home-event"><div className="new-section-heading"><h2>Up next</h2><Link href="/events">Full schedule →</Link></div>{upcoming ? <EventCard event={upcoming} gameTitle={upcoming.gameSlug ? bySlug.get(upcoming.gameSlug)?.title : null} /> : <div className="new-panel new-pad"><h3>Start a tournament</h3><p>Gather your friends around a game you love.</p><Link className="new-button primary" href="/events/create">Create event</Link></div>}</section>
        <div id="this-week"><Suspense fallback={<FreeGamesSectionFallback />}><FreeGamesSection diversifyStores /></Suspense></div>
        <NewHomeGames games={newestForClient} title="Newest Games" counts={counts} />
        <NewHomeEditions candidates={newestEditions} />
        <FeaturedModsRow candidates={modCandidates} limit={8} title="Newest Mods" grid />
      </div>
      <aside className="new-home-rail">
        <section className="new-panel new-pad friend-view-cta">
          <h2><NavIcon name="friendView" size={24} />Friend View</h2>
          <p>See who’s free and invite friends without leaving your game.</p>
          {launcherLinked ? (
            <a className="new-button primary" href={`${launcherScheme}://friend-size`}>Open Friend View</a>
          ) : (
            <Link className="new-button primary" href="/launcher">Get the free launcher</Link>
          )}
        </section>
        {enhancements.length > 0 ? <section className="new-panel new-pad"><p className="friend-view-eyebrow">Only on PlayBound</p><h2>Games run better in the launcher</h2><ul className="mt-2 space-y-1.5 text-sm">{enhancements.map(e => <li key={e.key} className="flex justify-between gap-3"><span>{e.title}</span><span className="font-bold whitespace-nowrap">{e.count} games</span></li>)}</ul><p className="mt-2 text-xs text-muted-foreground">Each game page shows exactly what it gets.</p><Link className="new-button primary mt-3" href="/launcher#enhancements">See what it adds</Link></section> : null}
        <section className="new-panel new-pad"><h2>Discover more</h2><nav className="new-rail-links"><Link href="/collections">Curated collections →</Link><Link href="/deals">Free games & deals →</Link><Link href="/weekly">Weekly newsletter →</Link><Link href="/multiplayer">Community servers →</Link></nav></section>
      </aside>
    </div>
  </div>;
}
