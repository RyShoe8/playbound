import { answersFor } from "@/lib/publicFacts/store";
import { isBaseGameRequirement } from "@/lib/access/resolver";
import { ObservedActivity } from "@/components/catalog/ObservedActivity";
import { MULTIPLAYER_ADAPTERS } from "@/lib/multiplayer/adapters";
import { ReviewedAnswers } from "@/components/catalog/ReviewedAnswers";
import { guideHref, guidePublished } from "@/lib/publicFacts/guides";
import { gameOptions } from "@/lib/publicFacts/readiness";
import { factsEnabled, technicalFacts } from "@/lib/publicFacts";
import { GameDecision } from "@/components/catalog/DecisionPanel";
import {needsPcDisc} from "@/lib/access/discOnly";
import { GameCheckin } from "@/components/GameCheckin";
import { hasCheckins } from "@/lib/gameCheckins";
import { GameActivity } from "@/components/GameActivity";
import { CompletionTimes } from "@/components/CompletionTimes";
import { Suspense } from "react";
import { ShareButtons } from "@/components/ShareButtons";
import { SITE_URL } from "@/lib/site";
import { modNounFor } from "@/lib/modNoun";
import { GameSubmitCtas } from "@/components/submissions/GameSubmitCtas";
import Link from "next/link";
import { notFound, permanentRedirect, unstable_rethrow } from "next/navigation";
import { gamePageSession } from "./session";
import { GameLiveProvider, GameHeroPlayingNow } from "./GameLive";
import { ChevronDown, Film, Gamepad2, Image as ImageIcon, Newspaper, Play, Sparkles, Wrench } from "lucide-react";
import dbConnect from "@/lib/db";
import Review from "@/lib/models/Review";
import GuidePost from "@/lib/models/GuidePost";
import DiscussionTopic from "@/lib/models/DiscussionTopic";
import LibraryModEntry from "@/lib/models/LibraryModEntry";
import { fetchGithubReleases } from "@/lib/github";
import { getGame, canonicalSlugFor } from "@/lib/catalog";
import { isTestingGameStatus } from "@/lib/catalogStatus";
import { listUnlockedByMaster } from "@/lib/masterCopy";
import { getDeveloper } from "@/lib/developers";
import { latestModified, gamePageModified } from "@/lib/pageModified";
import { listPublicEditionsForGame, hasChoosableEditions } from "@/lib/editions";
import type { Edition } from "@/lib/editionTypes";
import { isBrowserGame } from "@/lib/gameLaunch";
import { hasServerBrowser } from "@/lib/servers/registry";
import { hasControls } from "@/lib/controls/types";
import { EditionsSection } from "@/components/editions/EditionsSection";
import type { Game, Developer } from "@/lib/data/types";
import { GameArt } from "@/components/GameArt";
import { GameFeatureIcon } from "@/components/GameFeatureIcon";
import { GameSoundtrack } from "@/components/GameSoundtrack";
import { LaunchBadge } from "@/components/GameCard";
import { CompatibleGearList } from "@/components/gear/CompatibleGearList";
import { GameHardwareCompatibility } from "@/components/hardware/GameHardwareCompatibility";
import { ContentForm } from "@/components/ContentForm";
import { ReviewList } from "@/components/reviews/ReviewList";
import { EditorialReviewList, RatingBadges, RatingsSummary } from "@/components/reviews/Ratings";
import { getRatings } from "@/lib/ratingsData";
import { DiscussionBoard } from "@/components/discussion/DiscussionBoard";
import { GameUpcomingEvents } from "@/components/events/GameUpcomingEvents";
import { ScrollActiveTab } from "@/components/discussion/ScrollActiveTab";
import { visibleCategories } from "@/lib/discussion/categories";
import { resolvedGameUgcFilter } from "@/lib/gameUgcScope";
import { getDiscordPresence } from "@/lib/discordPresence";
import { withOutboundUtm } from "@/lib/utm";
import { GameFriendsWidget } from "@/components/friends/GameFriendsWidget";
import { GameMultiplayerSection } from "@/components/GameMultiplayerSection";
import { PlayTogetherPanel } from "@/components/game/PlayTogetherPanel";
import { GameAdminStatusBar } from "@/components/game/GameAdminStatusBar";
import { canViewAdmin } from "@/lib/adminAccess";
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { Avatar, Badge, EmptyHint } from "@/components/ui/bits";
import { cn } from "@/lib/utils";
import { modsForGame } from "@/lib/mods";
import { LauncherInstallButton } from "@/components/LauncherInstallButton";
import { MasterCopyUnlocks } from "@/components/MasterCopyUnlocks";
import { getStoreAffiliateMap } from "@/lib/commerce/affiliates";
import { FreeOfferBanner } from "@/components/FreeOfferBanner";
import { offersForGame } from "@/lib/freeOffers/service";
import { GameInstallContent } from "@/components/GameInstallContent";
import { InstallHealthNotice } from "@/components/InstallHealthNotice";
import { ModCard } from "@/components/ModCard";
import { launcherPlayModUrl } from "@/lib/launcher";
import {
  JsonLd,
  graph,
  videoGameSchema,
  qualityReviewSchema,
  faqSchema,
  breadcrumbSchema,
  howToSchema,
} from "@/components/JsonLd";
import { TelemetryOnce } from "@/components/TelemetryOnce";
import { pageMetadata, privateMetadata, gameDescription, gameTitle } from "@/lib/seo";
import { canAccessTesting, viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import { availableComparisonsFeaturing } from "@/lib/comparisonsAvailable";
import { withAccurateMultiplayerFaq } from "@/lib/multiplayerFaq";
import { alternativePages } from "@/lib/data/alternatives";
import { classifyMediaUrl, heroMediaItems } from "@/lib/mediaEmbed";
import { GameHeroMedia } from "@/components/GameHeroMedia";
import { LegacyControlsAnchor } from "./ControlTypeSwitcher";
import { GameControlsContent } from "./GameControlsContent";
import { GameEnhancementChips, GameEnhancementsSection } from "@/components/GameEnhancements";
import { TrailerFrame } from "@/components/TrailerFrame";
import { HlsVideo } from "@/components/HlsVideo";
import { deriveInstallSteps, deriveFaq } from "@/lib/enrich";
import {
  GameActivityAside,
  GameActivityAsideFallback,
  GameCommerceSection,
  GameCommunityAside,
  GameEditionsBlock,
  GameFeaturingAside,
  GameHeroActions,
  GameHeroActionsFallback,
  GameHeroInLibraryBadge,
  GameIncompatibilityBannerAsync,
  GameSimilarBlock,
  GameSimilarFallback,
  GameTabCount,
  GameWhyIssueLink,
} from "./GamePageIslands";

/**
 * The game page subnav, in its one fixed order (Ryan, Dec 17 2026):
 * Overview, Editions, Mods, Media, Controls, Install, Reviews, Achievements,
 * then the rest. The launcher's game page uses the same order
 * (launcher/renderer/views/detail.js). Servers is a link to the filtered
 * server browser, not a tab, but it takes its place in the same row.
 */
const GAME_NAV_ORDER = [
  "overview",
  "editions",
  "mods",
  "media",
  "controls",
  "install",
  "reviews",
  "achievements",
  "servers",
  "guides",
  "news",
  "discussion",
] as const;
type NavKey = (typeof GAME_NAV_ORDER)[number];

const tabs = GAME_NAV_ORDER.filter((k): k is Exclude<NavKey, "servers"> => k !== "servers");
type Tab = Exclude<NavKey, "servers">;

type GamePageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; category?: string; sort?: string; filter?: string; q?: string }>;
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const includeTesting = canAccessTesting((await gamePageSession())?.user);
  const game = await getGame(slug, { includeTesting });
  if (!game) {
    // Renamed games redirect from the page body; anything else is a real 404.
    // Raised here, ahead of the streamed loading skeleton, so crawlers see a
    // 404 status instead of a 200 with no heading.
    if (await canonicalSlugFor(slug)) return privateMetadata("Game Not Found");
    notFound();
  }
  if (isTestingGameStatus(game.status)) return privateMetadata(gameTitle(game));

  // The canonical collapses all nine ?tab= variants into one indexable URL.
  return pageMetadata({
    title: gameTitle(game),
    description: gameDescription(game),
    path: `/games/${game.slug}`,
    imageAlt: game.coverImage ? `${game.title} cover art` : game.title,
    images: [game.coverImage || `/api/og?title=${encodeURIComponent(game.title)}`],
  });
}

async function safeQuery<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    await dbConnect();
    return await fn();
  } catch (err) {
    console.error("DB query failed:", err);
    return fallback;
  }
}

export async function GamePageFrame({
  params,
  searchParams,
}: GamePageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  if(slug==="unmech3" && await getGame("mechwarrior-3")){
    const query=new URLSearchParams(Object.entries(sp).filter(([,v])=>typeof v==="string") as [string,string][]).toString();
    permanentRedirect("/games/mechwarrior-3/editions/unmech3"+(query?"?"+query:""));
  }
  const { tab: rawTab } = sp;

  // One session read for testing-catalog access + signed-in UI.
  const session = await gamePageSession();
  const includeTesting = canAccessTesting(session?.user);
  const game = await getGame(slug, { includeTesting });
  if (!game) {
    // The game may have been renamed; send its old URL to the current one so
    // indexed links and shared pages keep working instead of 404ing.
    const canonical = await canonicalSlugFor(slug);
    if (canonical) {
      const qs = new URLSearchParams(
        Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]
      ).toString();
      permanentRedirect(`/games/${canonical}${qs ? `?${qs}` : ""}`);
    }
    notFound();
  }

  const tab: Tab = tabs.includes(rawTab as Tab) ? (rawTab as Tab) : "overview";
  // Trailers and screenshots for the hero reel — the same URLs the Media tab
  // renders, ordered videos-first. Empty for a game with no media, which is
  // what keeps the generated-art hero for those.
  const heroMedia = heroMediaItems(game.videos, game.screenshots);

  // Critical path only: developer + editions for hero chooser and static schema.
  const editionList = listPublicEditionsForGame(game);
  const [developer, editions, gameMods, gameOffers, answers] = await Promise.all([
    getDeveloper(game.developerSlug),
    editionList,
    // Awaited here so the Mods tab can be hidden when a game has none. The tab
    // filter below used to call modsForGame() without awaiting and read .length
    // off the Promise, which is undefined — so the comparison never matched and
    // the tab showed on every game regardless. listMods is cached per request,
    // so ModsTab re-reading this costs nothing.
    modsForGame(game.slug, { includeTesting }),
    offersForGame(game.slug),
    editionList.then(editions => answersFor({ game, editions })),
  ]);
  const choosable = hasChoosableEditions(editions);
  const hasBase = editions.some(e=>e.virtual || e.slug==="official" || (e.type==="official" && e.slug==="default"));
  const lastModified = latestModified(gamePageModified(game, editions, gameMods), answers.map(item => item.published));
  const signedIn = Boolean(session?.user);

  const activeOffer = gameOffers.find((o) => o.isActive) || null;
  const historicalOffers = gameOffers.filter((o) => !o.isActive);

  const panels = factsEnabled(game.slug) && gameOptions(game, editions).ready;
  const grouped = panels && process.env.PLAYBOUND_GROUP_NAV !== "off";
  const root = "/games/" + game.slug;
  const setup = grouped ? technicalFacts(game) : undefined;
  const available = GAME_NAV_ORDER.filter((key) => {
    // Hide tabs that could only ever say "nothing here". An explicitly
    // opened tab stays visible, and old links to hidden tabs still work.
    if (key === tab) return true;
    switch (key) {
      case "editions":
        // Only for games that actually have a choice; the generated
        // Official edition alone is not one.
        return choosable;
      case "mods":
        return gameMods.length > 0;
      case "media":
        return hasMedia(game);
      case "controls":
        // A sourced setup guide can help players even before default bindings are verified.
        return (
          hasControls(game.controls) ||
          Boolean(game.controls?.unlistedControllerSource && game.controls.notes?.trim())
        );
      case "servers":
        return hasServerBrowser(game.slug);
      case "news":
        return Boolean(game.githubRepo);
      default:
        return true;
    }
  });
  const renderTab = (key: NavKey) => (
    <Link
      key={key}
      href={
        key === "overview"
          ? `/games/${game.slug}`
          : key === "servers"
            ? `/multiplayer?game=${encodeURIComponent(game.slug)}`
            : key === "controls" || key === "install"
              ? guideHref(game, key)
              : `/games/${game.slug}?tab=${key}`
      }
      data-tab={key}
      aria-current={tab === key ? "page" : undefined}
      className={cn(
        "border-b-2 px-3 py-3 text-sm font-semibold whitespace-nowrap capitalize transition-colors",
        tab === key
          ? "border-primary text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground"
      )}
    >
      {key === "mods"
        ? modNounFor(game.slug).many
        : key === "install" && isBrowserGame(game)
          ? // A browser game has nothing to install; the tab keeps the
            // how-to-play steps, so it is relabelled, not hidden.
            "play"
          : key}
      {(key === "discussion" || key === "reviews") && (
        <Suspense fallback={null}>
          <GameTabCount gameSlug={game.slug} kind={key} />
        </Suspense>
      )}
    </Link>
  );
  function group(label: string, keys: NavKey[], extra?: React.ReactNode) {
    const entries = keys.filter(k => available.includes(k));
    if (!entries.length && !extra) return null;
    return <details key={label + tab} name="sections" className="text-sm">
      <summary className={cn("cursor-pointer px-3 py-3 font-semibold", keys.includes(tab) && "text-primary")}>{label}</summary>
      <div className="absolute inset-x-2 top-full z-30 flex flex-wrap rounded-b-xl border border-border bg-card p-2 shadow-xl">
        {entries.map(renderTab)}{extra}
      </div>
    </details>;
  }

  return (
    <GameLiveProvider key={game.slug} slug={game.slug}>
    <div className="new-game-page">
      <TelemetryOnce
        event="game_viewed"
        properties={{ gameSlug: game.slug, gameTitle: game.title }}
      />
      <JsonLd
        data={graph(
          videoGameSchema(game, developer, {
            dateModified: lastModified,
          }),
          qualityReviewSchema(game),
          faqSchema(game.faq ?? []),
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Games", path: "/discover" },
            { name: game.title, path: `/games/${game.slug}` },
          ])
        )}
      />

      {canViewAdmin(session?.user?.role) && (
        <Suspense fallback={null}>
          <GameAdminStatusBar slug={game.slug} />
        </Suspense>
      )}

      {isTestingGameStatus(game.status) && (
        <div className="border-b border-amber-500/40 bg-amber-400/10 px-4 py-2 text-center text-sm font-semibold text-amber-700 dark:text-amber-300 sm:px-6 lg:px-8">
          {game.status === "ready" ? "Ready for release" : "Testing"}
        </div>
      )}

      {/* ── Hero ───────────────────────────────────────────────── */}
      <section
        className={`new-game-hero relative overflow-hidden border-b border-border ${
          /*
           * Height only when there is something to look at. The hero has
           * always been as tall as its own text, which is right for a game
           * with generated art and far too short to crop a screenshot into.
           */
          heroMedia.length > 0 ? "flex min-h-[24rem] flex-col sm:min-h-[30rem]" : ""
        }`}
      >
        {/*
          * Trailers and screenshots, arrowed through like Steam. A game with
          * no media keeps the generated art it always had, so nothing about
          * the page changes for the titles that have none. The Media tab is
          * untouched — this is a second view of those URLs, not a move.
          */}
        {heroMedia.length > 0 ? (
          <GameHeroMedia key={`${game.slug}-${tab}`} items={heroMedia} title={game.title} poster={game.coverImage} />
        ) : (
          <GameArt game={game} showTitle={false} className="absolute inset-0" />
        )}
        {/*
          * pointer-events-none matters: these cover the whole hero, and without
          * it the reel's arrows and dots would be unclickable.
          *
          * The vertical scrim is lighter over real media than over generated
          * art. The old value was tuned against a flat two-colour gradient,
          * where washing it out costs nothing; over a screenshot it costs the
          * screenshot. The horizontal one then buys the title block its
          * contrast back without dimming the whole frame.
          */}
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${
            heroMedia.length > 0
              ? "from-background via-background/50 to-background/10"
              : "from-background via-background/70 to-background/20"
          }`}
        />
        {heroMedia.length > 0 ? (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/85 via-background/25 to-transparent" />
        ) : null}
        {/*
          * mt-auto is what puts the words at the foot of a hero that is now
          * taller than they are; without it they sit at the top and the install
          * buttons float in the middle of the artwork.
          *
          * pointer-events-auto belongs on the blocks that are actually
          * interactive, never on the row. A row is full width, so re-enabling
          * it there covers the reel with a transparent sheet — including the
          * gap between the title and the buttons, which is exactly where the
          * play control sits.
          */}
        <div className="new-game-intro pointer-events-none relative z-10 mt-auto px-4 pt-24 pb-14 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="pointer-events-auto max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <LaunchBadge game={game} />
                <Suspense fallback={null}>
                  <GameHeroInLibraryBadge slug={game.slug} />
                </Suspense>
                {game.genres.map((g) => (
                  <Link key={g} href={`/discover?genre=${encodeURIComponent(g)}`} className="pointer-events-auto">
                    <Badge tone="outline">{g}</Badge>
                  </Link>
                ))}
              </div>
              <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">{game.title}</h1>
              <p className="mt-2 text-muted-foreground sm:text-lg">{game.tagline}</p>
              <div className="mt-3">
                <GameHeroPlayingNow />
              </div>
              {panels && (needsPcDisc(game.slug) || isBaseGameRequirement(game.access)) &&
                <p className="mt-2 text-sm font-semibold">{needsPcDisc(game.slug) ? "Original PC disc required for the base game" : "Requires your own copy or original game files"}</p>}
              {!panels && <div className="mt-3 empty:hidden">
                <Suspense fallback={null}>
                  <GameHeroRatings slug={game.slug} />
                </Suspense>
              </div>}
              <Suspense fallback={null}>
                <GameEnhancementChips game={game} editions={editions} href={`/games/${game.slug}#playbound-enhancements`} />
              </Suspense>
            </div>
            <div className="pointer-events-auto flex flex-wrap items-center gap-2 [&>:is(a,button)]:h-11 [&>:is(a,button)]:px-5 [&>:is(a,button)]:text-[15px] [&>:is(a,button)>svg]:size-[18px]">
              <Suspense fallback={<GameHeroActionsFallback game={game} choosable={choosable} hasBase={hasBase} />}>
                <GameHeroActions game={game} choosable={choosable} hasBase={hasBase} />
              </Suspense>
              {panels && game.launcherInstall?.versionCheckStatus === "broken" &&
                <div className="basis-full"><InstallHealthNotice game={game} /></div>}
              {!panels && <ShareButtons url={`${SITE_URL}/games/${game.slug}`} title={game.title} text={game.tagline} kind="game" slug={game.slug} tone="onImage" className="[&>button]:h-11 [&>button]:px-5 [&>button]:text-[15px] [&>button>svg]:size-[18px]" />}
            </div>
          </div>

          {(activeOffer || historicalOffers.length > 0) && (
            <div className="pointer-events-auto mt-6">
              <FreeOfferBanner activeOffer={activeOffer} historicalOffers={historicalOffers} />
            </div>
          )}
        </div>
      </section>

      <Suspense fallback={null}>
        <GameIncompatibilityBannerAsync game={game} />
      </Suspense>

      {/* ── Tabs ───────────────────────────────────────────────── */}
      <nav aria-label="Game sections" className={cn("new-game-tabs no-scrollbar sticky top-0 z-20 flex gap-1 border-b border-border bg-background/95 px-2 backdrop-blur-md sm:px-6 lg:px-8", grouped ? "flex-wrap items-center" : "overflow-x-auto")}>
        <ScrollActiveTab activeKey={tab} />
        <LegacyControlsAnchor slug={game.slug} active={tab === "controls"} />
        {grouped ? <>
          {available.filter(key => key === "overview" || key === "editions").map(renderTab)}
          {Object.hasOwn(MULTIPLAYER_ADAPTERS, game.slug) &&
            <Link className="px-3 py-3 text-sm font-semibold" href={`/play-with-friends/${game.slug}`}>Play online</Link>}
          {available.includes("mods") && renderTab("mods")}
          {group("Support", ["install", "controls"], <>
            {answers.filter(a => a.guide && ["fixes", "saves", "requirements"].includes(a.scope.topic)).map(a =>
              <Link key={a.scope.topic} className="p-3 capitalize" href={root + "/" + a.scope.topic}>{a.scope.topic} guide</Link>)}
            {!!setup?.setup.length && <Link className="p-3" href={root + "#launch-fixes"}>Launch settings</Link>}
            {!!setup?.saves.length && <Link className="p-3" href={root + "#save-locations"}>Saves</Link>}
            {game.systemRequirements?.min && <Link className="p-3" href={root + "#system-requirements"}>Requirements</Link>}
          </>)}
          {group("Community", ["servers", "reviews", "discussion", "guides"])}
          {group("More", ["media", "achievements", "news"])}
        </> : available.map(renderTab)}
      </nav>

      <div className="px-4 py-8 sm:px-6 lg:px-8">
        {tab === "overview" && (
          <OverviewTab
            panels={panels}
            game={game}
            developer={developer}
            editions={editions}
            includeTesting={includeTesting}
          />
        )}
        {tab === "overview" && (
          <ShareButtons
            variant="row"
            className="mt-10 border-t border-border pt-6"
            url={`${SITE_URL}/games/${game.slug}`}
            title={game.title}
            text={game.tagline}
            kind="game"
            slug={game.slug}
          />
        )}
        {(tab === "install" || tab === "controls") && guidePublished(game, tab) &&
          <p className="mb-4"><Link href={guideHref(game, tab)} className="text-sm font-semibold text-primary underline">Open the standalone {tab === "controls" ? "controls" : "installation"} guide</Link></p>}
        {tab === "controls" && (
          <section id="controls" className="scroll-mt-24">
            {hasControls(game.controls) ? (
              <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-muted/30" />}>
                <GameControlsContent game={game} />
              </Suspense>
            ) : game.controls?.unlistedControllerSource && game.controls.notes?.trim() ? (
              <div className="space-y-3 rounded-xl border border-border bg-card p-5">
                <h2 className="text-xl font-bold">Finding your controls</h2>
                <p>{game.controls.notes}</p>
                <p className="text-sm text-muted-foreground">Default bindings haven&apos;t been verified yet.</p>
              </div>
            ) : <p className="text-muted-foreground">Controls haven&apos;t been documented for this game yet.</p>}
          </section>
        )}
        {tab === "install" && (needsPcDisc(game.slug) ? (
          <section className="space-y-4"><h2 className="text-xl font-bold">Original PC disc required</h2>
            <p>PlayBound does not include the base game. Install from your own PC disc and use Add to Library to locate your copy. Downloadable editions are listed separately.</p>
            <GameCommerceSection game={game} affiliates={await getStoreAffiliateMap()} />
          </section>
        ) : (
          <>
            <JsonLd
              data={graph(
                howToSchema(
                  game,
                  game.installSteps?.length ? game.installSteps : deriveInstallSteps(game)
                ),
                faqSchema(game.faq?.length ? game.faq : (withAccurateMultiplayerFaq({ ...game, faq: deriveFaq(game) }).faq ?? []))
              )}
            />
            {/* Above the instructions on purpose: if the download is currently
                dead, that is the first thing a reader needs, not the last. */}
            <div className="mb-4">
              <InstallHealthNotice game={game} />
            </div>
            <GameInstallContent game={game} />
          </>
        ))}
        {tab === "mods" && (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted/40" />}>
            <ModsTab game={game} />
          </Suspense>
        )}
        {tab === "guides" && (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted/40" />}>
            <GuidesTabAsync gameSlug={game.slug} isSignedIn={signedIn} />
          </Suspense>
        )}
        {tab === "achievements" && <GameActivity slug={game.slug} achievements title={game.title} steamAppId={game.steamAppId} />}
        {tab === "news" && (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted/40" />}>
            <NewsTabAsync game={game} />
          </Suspense>
        )}
        {tab === "discussion" && (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted/40" />}>
            <DiscussionTabSection
              game={game}
              isSignedIn={signedIn}
              query={{
                category: sp.category,
                sort: sp.sort,
                filter: sp.filter,
                q: sp.q,
              }}
            />
          </Suspense>
        )}
        {tab === "reviews" && (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted/40" />}>
            <ReviewsTabAsync gameSlug={game.slug} isSignedIn={signedIn} editions={editions} />
          </Suspense>
        )}
        {tab === "media" && <MediaTab game={game} />}
        {tab === "editions" && (
          <Suspense fallback={<EditionsSectionFallback game={game} editions={editions} />}>
            <GameEditionsBlock game={game} editions={editions} />
          </Suspense>
        )}
        <GameSubmitCtas gameSlug={game.slug} gameTitle={game.title} />
        {lastModified && (
          <p className="mt-10 text-xs text-muted-foreground">
            Last updated{" "}
            <time dateTime={lastModified}>
              {new Date(lastModified).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}
            </time>
          </p>
        )}
      </div>
    </div>
    </GameLiveProvider>
  );
}

export default function GamePage(props: GamePageProps) {
  return <GamePageFrame {...props} />;
}

/* ────────────────────────── Tabs ────────────────────────── */

async function OverviewTab({
  panels,
  game,
  developer,
  editions,
  includeTesting,
}: {
  game: Game;
  developer: Developer | undefined;
  panels: boolean;
  editions: Edition[];
  includeTesting: boolean;
}) {
  if (!game) return null;
  const [affiliates, unlocks, relatedComparisons] = await Promise.all([
    getStoreAffiliateMap(),
    game.masterCopy ? listUnlockedByMaster(game.slug, { includeTesting }) : Promise.resolve(null),
    availableComparisonsFeaturing(game.slug),
  ]);
  const relatedAlternatives = alternativePages.filter((p) =>
    p.picks.some((pick) => pick.slug === game.slug)
  );

  /*
   * comparableTo is a curated list of plain names (franchises, commercial
   * games, sometimes other catalog games) — not slugs. Resolve each one to a
   * real /compare or /alternatives page only when one already exists and
   * genuinely features it, rather than guessing a link that might 404.
   */
  const comparableToLinks = await Promise.all(
    (game.comparableTo ?? []).map(async (name) => {
      const norm = name.trim().toLowerCase();
      for (const c of relatedComparisons) {
        const otherSlug = c.aSlug === game.slug ? c.bSlug : c.aSlug;
        const otherTitle =
          c.bExternal && otherSlug === c.bSlug ? c.bExternal.name : (await getGame(otherSlug))?.title;
        if (otherTitle && otherTitle.toLowerCase() === norm) {
          return { name, href: `/compare/${c.slug}` };
        }
      }
      for (const p of relatedAlternatives) {
        if (p.commercialGame.toLowerCase() === norm || p.aliases.some((a) => a.toLowerCase() === norm)) {
          return { name, href: `/alternatives/${p.slug}` };
        }
      }
      return { name, href: null as string | null };
    })
  );

  return (
    <div className="new-game-overview grid gap-10 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-10">
        <ReviewedAnswers game={game} editions={editions} />
        {panels && <GameDecision game={game} editions={editions} />}
        <ObservedActivity slug={game.slug} />
        {panels && <Suspense fallback={null}><GameHeroRatings slug={game.slug} /></Suspense>}
        {unlocks ? <MasterCopyUnlocks game={game} unlocks={unlocks} affiliates={affiliates} /> : null}

        <GameCommerceSection game={game} affiliates={affiliates} />

        {supportsMultiplayer(game) && (
          <PlayTogetherPanel slug={game.slug} title={game.title} maxPlayers={game.maxPlayers} />
        )}

        {supportsMultiplayer(game) && (
          <GameMultiplayerSection gameSlug={game.slug} gameTitle={game.title} />
        )}

        {game.thatOneThing && (
          <section className="relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/15 via-card to-card p-6 shadow-sm sm:p-7">
            <div aria-hidden className="absolute -right-10 -top-12 size-36 rounded-full bg-primary/15 blur-3xl" />
            <div className="relative flex gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/15 text-primary shadow-sm">
                <Sparkles className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold tracking-[0.18em] text-primary uppercase">
                  That One Thing
                </p>
                <h2 className="mt-1 text-xl font-extrabold tracking-tight sm:text-2xl">
                  Why {game.title} sticks with us
                </h2>
                <p className="mt-2 text-base leading-relaxed text-foreground/85 sm:text-lg">
                  {game.thatOneThing}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* What the launcher adds to this game: cloud saves, Connect, fixes,
            controller setup. Each claim comes from the data the launcher acts
            on (see lib/launcherEnhancements.ts); renders nothing when the
            launcher does nothing special for this game. */}
        <Suspense fallback={null}>
          <GameEnhancementsSection game={game} editions={editions} />
        </Suspense>

        {/* Editions sit high on the page: when a game has several, which one
            to install is the reader's first decision, ahead of the blurb.
            Renders nothing for games with only the generated Official one.

            Skipped on a master copy that already listed editions above:
            "What this copy unlocks" shows the same cards, so a second
            "Available editions" block further down just repeats them —
            Morrowind rendered OpenMW, TES3MP, Classic GOTY and Tamriel
            Rebuilt twice on one page. Games with no master-copy block still
            need this, and it is the only place their editions appear. */}
        {unlocks && (unlocks.editions.length > 0 || (unlocks.standaloneEditions?.length ?? 0) > 0) ? null : (
          <Suspense fallback={<EditionsSectionFallback game={game} editions={editions} />}>
            <GameEditionsBlock game={game} editions={editions} />
          </Suspense>
        )}

        {/* Carded like "Why we picked it" and "Who it's for" below. This was
            the one bare block in the column, so the longest prose on the page
            was also the only part with no container to sit in. */}
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">About {game.title}</h2>
          {game.longDescription ? (
            <div className="mt-3 space-y-4 leading-relaxed text-muted-foreground">
              {game.longDescription.split("\n\n").map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          ) : (
            <p className="mt-3 leading-relaxed text-muted-foreground">{game.description}</p>
          )}
        </section>

        {game.whyWePickedIt && (
          <section className="rounded-xl border-l-4 border-primary bg-card p-5">
            <h2 className="text-lg font-bold">Why we picked it</h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">{game.whyWePickedIt}</p>
            <Suspense fallback={null}>
              <GameWhyIssueLink gameSlug={game.slug} />
            </Suspense>
          </section>
        )}

        {(game.bestFor?.length || game.notFor?.length) && (
          <section id="player-fit" className="scroll-mt-24">
            <h2 className="text-lg font-bold">Who it&apos;s for</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {game.bestFor?.length ? (
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                    Great if you want
                  </p>
                  <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
                    {game.bestFor.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span aria-hidden className="text-primary">
                          +
                        </span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {game.notFor?.length ? (
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Look elsewhere if
                  </p>
                  <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
                    {game.notFor.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span aria-hidden>−</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </section>
        )}

        <section>
          <h2 className="text-lg font-bold">Features</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {game.features.map((f) => (
              <div key={f} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm">
                <GameFeatureIcon feature={f} /> {f}
              </div>
            ))}
          </div>
        </section>

        <GameSoundtrack title={game.title} soundtrack={game.soundtrack} />

        <section>
          <Suspense fallback={<div className="h-24 animate-pulse rounded-xl bg-muted/30" />}>
            <GameHardwareCompatibility gameSlug={game.slug} />
          </Suspense>
        </section>

        <section id="system-requirements" className="scroll-mt-24">
          <h2 className="text-lg font-bold">System Requirements</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Minimum</p>
              <p className="mt-1.5 text-sm">{game.systemRequirements.min}</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Recommended</p>
              <p className="mt-1.5 text-sm">{game.systemRequirements.recommended}</p>
            </div>
          </div>
        </section>

        {/* Question-shaped headings that mirror real queries. Paired with
            FAQPage schema, this is the highest-yield block for AI citation. */}
        {game.faq?.length ? (
          <section>
            <h2 className="text-lg font-bold">
              Frequently asked questions about {game.title}
            </h2>
            <div className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
              {game.faq.map((item) => (
                <div key={item.q} className="p-4">
                  <h3 className="font-semibold">{item.q}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {comparableToLinks.length > 0 && (
          <section>
            <h2 className="text-lg font-bold">Similar to</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {comparableToLinks.map(({ name, href }) =>
                href ? (
                  <Link
                    key={name}
                    href={href}
                    className="rounded-full border border-border bg-card px-3 py-1.5 text-sm font-semibold transition-colors hover:border-primary/40"
                  >
                    {name} →
                  </Link>
                ) : (
                  <span
                    key={name}
                    className="rounded-full border border-border bg-card px-3 py-1.5 text-sm font-semibold text-muted-foreground"
                  >
                    {name}
                  </span>
                )
              )}
            </div>
          </section>
        )}

        {(relatedComparisons.length > 0 || relatedAlternatives.length > 0) && (
          <section>
            <h2 className="text-lg font-bold">Compare and decide</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {relatedComparisons.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/compare/${c.slug}`}
                    className="block rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-semibold transition-colors hover:border-primary/40"
                  >
                    {c.title} →
                  </Link>
                </li>
              ))}
              {relatedAlternatives.map((p) => (
                <li key={p.slug}>
                  <Link
                    href={`/alternatives/${p.slug}`}
                    className="block rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-semibold transition-colors hover:border-primary/40"
                  >
                    {p.title} →
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <Suspense fallback={<div className="h-24 animate-pulse rounded-xl bg-muted/30" />}>
            <CompatibleGearList gameSlug={game.slug} gameTitle={game.title} />
          </Suspense>
        </section>

        <Suspense fallback={<GameSimilarFallback />}>
          <GameSimilarBlock game={game} />
        </Suspense>
      </div>

      <aside className="min-w-0 space-y-4">
        {hasCheckins(game.slug) && <GameCheckin key={game.slug} slug={game.slug} />}
        <CompletionTimes gameSlug={game.slug} />
        <Suspense fallback={<GameActivityAsideFallback />}>
          <GameActivityAside gameSlug={game.slug} />
        </Suspense>
        <GameActivity slug={game.slug} />
        <div className="hidden lg:block">
          <GameFriendsWidget gameSlug={game.slug} />
        </div>
        <Suspense fallback={null}>
          <GameUpcomingEvents gameSlug={game.slug} />
        </Suspense>
        {developer && (
          <Link
            href={`/developers/${developer.slug}`}
            className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
          >
            <Avatar name={developer.name} hue={developer.artHue} size="lg" />
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold tracking-wider text-muted-foreground uppercase">Developer</p>
              <p className="truncate font-bold">{developer.name}</p>
              <p className="text-xs break-words text-muted-foreground">{developer.tagline}</p>
            </div>
          </Link>
        )}
        <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
          {[
            ["Released", String(game.releaseYear)],
            ["License", game.license],
            ["Platforms", game.platforms.join(", ")],
            ["Download size", game.sizeMB >= 1000 ? `${(game.sizeMB / 1000).toFixed(1)} GB` : `${game.sizeMB} MB`],
            ["Launch", game.launchMethods.map((m) => (m === "install" ? "Install" : m === "server" ? "Dedicated Servers" : "Browser")).join(" · ")],
            ...(game.steamDeck ? [["Steam Deck", "Compatible"]] : []),
          ].map(([k, v]) => (
            <div key={k} className="flex items-start justify-between gap-4">
              <span className="text-muted-foreground">{k}</span>
              <span className="text-right font-medium">{v}</span>
            </div>
          ))}
          <a
            href={withOutboundUtm(game.website, { campaign: "game_page", content: game.slug })}
            target="_blank"
            rel="noreferrer"
            className="block pt-1 text-sm font-semibold text-primary hover:underline"
          >
            Official website →
          </a>
        </div>
        <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-muted/40" />}>
          <GameCommunityAside game={game} />
        </Suspense>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Tags</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {game.tags.map((t) => (
              <Link key={t} href={`/discover?tag=${encodeURIComponent(t)}`}>
                <Badge tone="neutral">{t}</Badge>
              </Link>
            ))}
          </div>
        </div>
        <Suspense fallback={null}>
          <GameFeaturingAside gameSlug={game.slug} />
        </Suspense>
      </aside>
    </div>
  );
}

function EditionsSectionFallback({ game, editions }: { game: Game; editions: Edition[] }) {
  // Show editions immediately without waiting on live player counts.
  return <EditionsSection game={game} editions={editions} />;
}

async function ModsTab({ game }: { game: Game }) {
  const includeTesting = await viewerCanSeeTesting();
  const mods = await modsForGame(game.slug, { includeTesting });

  let installedModSlugs = new Set<string>();
  try {
    const session = await gamePageSession();
    if (session?.user?.id) {
      await dbConnect();
      const rows = await LibraryModEntry.find({
        userId: session.user.id,
        installed: true,
        baseGameSlug: game.slug,
      })
        .select("modSlug")
        .lean();
      installedModSlugs = new Set(rows.map((r) => String(r.modSlug)));
    }
  } catch (err) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(err);
    console.error("Mods tab library load failed:", err);
  }

  if (mods.length === 0) {
    return (
      <div>
        <EmptyHint icon={Wrench}>
          {game.features.some((f) => f.toLowerCase().includes("mod"))
            ? `No PlayBound-listed ${modNounFor(game.slug).many} for ${game.title} yet — check back soon or the official community hub.`
            : `${game.title} doesn't have documented ${modNounFor(game.slug).many} on PlayBound yet.`}
        </EmptyHint>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold">{modNounFor(game.slug).many.replace(/^./, (c) => c.toUpperCase())} for {game.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {game.slug === "visual-pinball-x"
            ? "Install a table with the PlayBound Launcher and Play opens it straight in Visual Pinball X. Tables download from their author's page on VPForums; the first time, sign in with a free VPForums account."
            : "Install packageable mods with the PlayBound Launcher, or open hub pages for browse-only content."}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {mods.map((mod) => {
          const isExternal = mod.downloadKind === "external";
          const showPlay = installedModSlugs.has(mod.slug) && !isExternal;
          return (
            <ModCard
              key={mod.slug}
              mod={mod}
              baseGame={{
                slug: game.slug,
                title: game.title,
                coverImage: game.coverImage,
              }}
              meta={[
                isExternal
                  ? "Opens in your browser via the launcher"
                  : `Installs to ${mod.installRelativePath || "(game root)"}`,
                mod.sizeMB ? `~${mod.sizeMB} MB` : null,
                showPlay ? "Installed" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              actions={
                <>
                  {showPlay ? (
                    <a
                      href={launcherPlayModUrl(mod.slug)}
                      className="inline-flex items-center gap-1 rounded-full bg-play px-3 py-1.5 text-xs font-bold text-play-foreground hover:brightness-110"
                    >
                      <Play className="size-3 fill-current" /> Play {game.title}
                    </a>
                  ) : (
                    <LauncherInstallButton
                      slug={mod.slug}
                      kind="install-mod"
                      label={isExternal ? "Open with launcher" : "Install mod"}
                      className="border-transparent bg-play px-3 py-1.5 text-xs text-play-foreground"
                    />
                  )}
                  <Link
                    href={`/mods/${mod.slug}`}
                    className="rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-bold"
                  >
                    Details
                  </Link>
                </>
              }
            />
          );
        })}
      </div>
    </div>
  );
}

async function GuidesTabAsync({
  gameSlug,
  isSignedIn,
}: {
  gameSlug: string;
  isSignedIn: boolean;
}) {
  const items = await safeQuery(
    async () =>
      GuidePost.find({ gameSlug, ...await resolvedGameUgcFilter(gameSlug) })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
    []
  );
  return <GuidesTab gameSlug={gameSlug} isSignedIn={isSignedIn} items={items} />;
}

async function NewsTabAsync({ game }: { game: Game }) {
  const releases = game.githubRepo ? await fetchGithubReleases(game.githubRepo) : [];
  return <NewsTab game={game} releases={releases} />;
}

/** Editorial and Community Rating chips under the hero title, linking to Reviews. */
async function GameHeroRatings({ slug }: { slug: string }) {
  const ratings = await getRatings(slug);
  return <RatingBadges ratings={ratings} href={`/games/${slug}?tab=reviews`} />;
}

async function ReviewsTabAsync({
  gameSlug,
  isSignedIn,
  editions,
}: {
  gameSlug: string;
  isSignedIn: boolean;
  editions: Edition[];
}) {
  const [items, ratings] = await Promise.all([
    safeQuery(
      async () =>
        Review.find({ gameSlug, ...await resolvedGameUgcFilter(gameSlug) })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean(),
      []
    ),
    getRatings(gameSlug),
  ]);
  return (
    <div className="space-y-8">
      <RatingsSummary ratings={ratings} subject="this game" />
      <EditorialReviewList ratings={ratings} />
      <section>
        <h3 className="mb-3 text-sm font-bold">Community reviews</h3>
        <ReviewList
          gameSlug={gameSlug}
          isSignedIn={isSignedIn}
          items={items}
          showEditionLabels={hasChoosableEditions(editions)}
          editionNamesBySlug={new Map(editions.map((e) => [e.slug, e.name]))}
          hideSummary
        />
      </section>
    </div>
  );
}

function NewsTab({
  game,
  releases,
}: {
  game: Game;
  releases: Awaited<ReturnType<typeof fetchGithubReleases>>;
}) {
  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold">Releases</h2>
      {releases.length > 0 ? (
        <div className="space-y-3">
          {releases.map((r) => (
            <a
              key={r.tagName}
              href={withOutboundUtm(r.url, { campaign: "game_page", content: game.slug })}
              target="_blank"
              rel="noreferrer"
              className="block rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
            >
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Badge tone="brand">
                  <Newspaper className="size-3" /> GitHub Release
                </Badge>
                {r.publishedAt && new Date(r.publishedAt).toLocaleDateString()}
              </div>
              <h3 className="mt-2 font-bold">{r.name}</h3>
              {r.body && <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-muted-foreground">{r.body}</p>}
            </a>
          ))}
        </div>
      ) : (
        <EmptyHint icon={Newspaper}>
          No release notes available from GitHub for {game.title}.{" "}
          <a
            href={withOutboundUtm(game.website, { campaign: "game_page", content: game.slug })}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-primary hover:underline"
          >
            Check the official site
          </a>{" "}
          for updates.
        </EmptyHint>
      )}
    </div>
  );
}

interface PostDoc {
  _id: string;
  username: string;
  title: string;
  body: string;
  createdAt: string | Date;
  rating?: number;
}

async function DiscussionTabSection({
  game,
  isSignedIn,
  query,
}: {
  game: Game;
  isSignedIn: boolean;
  query: { category?: string; sort?: string; filter?: string; q?: string };
}) {
  const presence = await getDiscordPresence(game.communityLinks?.playboundDiscord?.guildId);
  const categories = visibleCategories(game);
  const filter = query.filter ?? "all";
  const sort = query.sort ?? "activity";
  const category = query.category;
  const q = query.q?.trim() ?? "";

  const mongoQuery: Record<string, unknown> = {
    gameSlug: game.slug,
    ...await resolvedGameUgcFilter(game.slug),
    status: { $ne: "removed" },
  };
  if (category && category !== "all") mongoQuery.category = category;
  if (filter === "unanswered") {
    mongoQuery.replyCount = 0;
    mongoQuery.isSolved = false;
  } else if (filter === "solved") {
    mongoQuery.isSolved = true;
  } else if (filter === "pinned") {
    mongoQuery.isPinned = true;
  }
  if (q) mongoQuery.$text = { $search: q };

  let sortSpec: Record<string, 1 | -1> = { isPinned: -1, lastReplyAt: -1, createdAt: -1 };
  if (sort === "newest") sortSpec = { isPinned: -1, createdAt: -1 };
  else if (sort === "replies") sortSpec = { isPinned: -1, replyCount: -1, lastReplyAt: -1 };

  const all = await safeQuery(
    () => DiscussionTopic.find(mongoQuery).sort(sortSpec).limit(40).lean(),
    []
  );
  const pinned = all.filter((t) => t.isPinned);
  const topics = all.filter((t) => !t.isPinned || filter === "pinned");

  const mapTopic = (t: (typeof all)[number]) => ({
    _id: String(t._id),
    slug: t.slug,
    title: t.title,
    category: t.category,
    replyCount: t.replyCount,
    viewCount: t.viewCount,
    isPinned: Boolean(t.isPinned),
    isSolved: Boolean(t.isSolved),
    status: t.status,
    lastReplyAt: t.lastReplyAt,
    createdAt: t.createdAt,
    authorUsername: t.authorUsername,
    lastReplyUsername: t.lastReplyUsername,
  });

  return (
    <DiscussionBoard
      gameSlug={game.slug}
      gameTitle={game.title}
      isSignedIn={isSignedIn}
      categories={categories}
      topics={topics.map(mapTopic)}
      pinned={filter === "pinned" ? [] : pinned.map(mapTopic)}
      communityLinks={game.communityLinks}
      query={query}
      presence={presence}
    />
  );
}

function GuidesTab({ gameSlug, isSignedIn, items }: { gameSlug: string; isSignedIn: boolean; items: PostDoc[] }) {
  return (
    <div className="space-y-6">
      <TelemetryOnce
        event="guide_viewed"
        properties={{ gameSlug }}
      />
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Guides</h2>
        <ContentForm kind="guide" gameSlug={gameSlug} isSignedIn={isSignedIn} />
      </div>
      {items.length > 0 ? (
        <div className="space-y-3">
          {items.map((g) => (
            <div key={String(g._id)} className="rounded-xl border border-border bg-card p-4">
              <p className="font-semibold">{g.title}</p>
              <p className="mt-1.5 line-clamp-4 whitespace-pre-line text-sm text-muted-foreground">{g.body}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {g.username} · {new Date(g.createdAt).toLocaleDateString()}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <EmptyHint>No guides yet — be the first to write one.</EmptyHint>
      )}
    </div>
  );
}

/**
 * Whether there is any media worth a tab.
 *
 * MediaTab renders its heading and counts regardless, so without this every
 * game with no screenshots or trailers would show a Media tab that opens onto
 * an empty gallery. The overview no longer embeds the gallery — the hero reel
 * already carries the media there, and this tab is the one place for the full set.
 */
function hasMedia(game: Game): boolean {
  return (game.screenshots?.filter(Boolean).length ?? 0) > 0 || (game.videos?.length ?? 0) > 0;
}

function MediaTab({ game }: { game: Game }) {
  const shots = game.screenshots?.filter(Boolean) ?? [];
  const vids = (game.videos ?? []).map(classifyMediaUrl);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-lg font-bold">Media</h2>
        <nav aria-label="Jump to media" className="flex items-center gap-2 text-xs text-muted-foreground">
          {vids.length > 0 && (
            <a href="#media-videos" className="font-medium text-primary hover:underline">
              {`${vids.length} ${vids.length === 1 ? "video" : "videos"}`}
            </a>
          )}
          {vids.length > 0 && shots.length > 0 && <span aria-hidden>·</span>}
          {shots.length > 0 && (
            <a href="#media-screenshots" className="font-medium text-primary hover:underline">
              {`${shots.length} ${shots.length === 1 ? "screenshot" : "screenshots"}`}
            </a>
          )}
        </nav>
      </div>

      {vids.length > 0 && (
        <details id="media-videos" open className="group scroll-mt-24 rounded-xl border border-border bg-card/50 overflow-hidden">
          <summary className="flex cursor-pointer select-none items-center justify-between px-4 py-3 bg-secondary/30 transition-colors hover:bg-secondary/50 font-semibold text-sm">
            <span className="flex items-center gap-2">
              <Film className="size-4 text-primary" />
              <span>Videos</span>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground font-normal">
                {vids.length}
              </span>
            </span>
            <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="p-4 grid grid-cols-1 gap-3">
            {vids.map((v) => (
              <div
                key={v.src}
                className="relative aspect-video overflow-hidden rounded-lg border border-border bg-black"
              >
                {v.kind === "youtube" || v.kind === "vimeo" ? (
                  <TrailerFrame
                    src={v.embedUrl}
                    title={`${game.title} video`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full"
                  />
                ) : (
                  <HlsVideo
                    src={v.src}
                    title={`${game.title} video`}
                    poster={game.coverImage || undefined}
                    className="h-full w-full object-contain"
                  />
                )}
              </div>
            ))}
          </div>
        </details>
      )}

      {shots.length > 0 ? (
        <details id="media-screenshots" open className="group scroll-mt-24 rounded-xl border border-border bg-card/50 overflow-hidden">
          <summary className="flex cursor-pointer select-none items-center justify-between px-4 py-3 bg-secondary/30 transition-colors hover:bg-secondary/50 font-semibold text-sm">
            <span className="flex items-center gap-2">
              <ImageIcon className="size-4 text-primary" />
              <span>Screenshots</span>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground font-normal">
                {shots.length}
              </span>
            </span>
            <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="p-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {shots.map((src, i) => (
              <a
                key={src}
                href={src}
                target="_blank"
                rel="noreferrer"
                className="relative aspect-video overflow-hidden rounded-lg border border-border bg-secondary transition-transform hover:scale-[1.01]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`${game.title} screenshot ${i + 1} of ${shots.length}`} className="h-full w-full object-cover" />
              </a>
            ))}
          </div>
        </details>
      ) : (
        vids.length === 0 && (
          <div className="space-y-3">
            <EmptyHint icon={Gamepad2}>
              No screenshots uploaded for {game.title} yet.
              {game.coverImage ? " Showing cover art below." : ""}
            </EmptyHint>
            {game.coverImage ? (
              <div className="relative aspect-video overflow-hidden rounded-lg border border-border">
                <GameArt game={game} showTitle={false} className="absolute inset-0" />
              </div>
            ) : null}
          </div>
        )
      )}
      <p className="text-xs text-muted-foreground">
        More screenshots and trailers live on{" "}
        <a
          href={withOutboundUtm(game.website, { campaign: "game_page", content: game.slug })}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-primary hover:underline"
        >
          the official {game.title} site
        </a>
        .
      </p>
    </div>
  );
}
