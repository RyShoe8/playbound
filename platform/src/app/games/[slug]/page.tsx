import {MultiPassBadge} from "@/components/MultiPassBadge";
import { GameEditorial } from "@/components/catalog/GameEditorial";
import { OverviewDescription } from "@/components/catalog/OverviewDescription";
import { answersFor } from "@/lib/publicFacts/store";
import { isBaseGameRequirement } from "@/lib/access/resolver";
import { ObservedActivity } from "@/components/catalog/ObservedActivity";
import { gameServerCapacity } from "@/lib/gameHost/serverCapacity";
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
import { GameLiveProvider } from "./GameLive";
import { ChevronDown, Radio, Film, Gamepad2, Image as ImageIcon, LayoutGrid, Newspaper, Play, Wrench } from "@/components/icons";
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
import { SystemRequirements } from "@/components/catalog/SystemRequirements";
import { ContentForm } from "@/components/ContentForm";
import { ReviewList } from "@/components/reviews/ReviewList";
import { EditorialReviewList, RatingBadges, RatingsSummary } from "@/components/reviews/Ratings";
import { getRatings } from "@/lib/ratingsData";
import { DiscussionBoard } from "@/components/discussion/DiscussionBoard";
import { GameUpcomingEvents } from "@/components/events/GameUpcomingEvents";
import { GameHeading } from "@/components/catalog/GameHeading";
import { CatalogNav } from "@/components/catalog/CatalogNav";
import { visibleCategories } from "@/lib/discussion/categories";
import { resolvedGameUgcFilter } from "@/lib/gameUgcScope";
import { getDiscordPresence } from "@/lib/discordPresence";
import { withOutboundUtm } from "@/lib/utm";
import { AcceptPlayInviteEffect } from "@/components/friends/AcceptPlayInviteEffect";
import { GameMultiplayerSection } from "@/components/GameMultiplayerSection";
import { PlayTogetherPanel } from "@/components/game/PlayTogetherPanel";
import { GameAdminStatusBar } from "@/components/game/GameAdminStatusBar";
import { canViewAdmin } from "@/lib/adminAccess";
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { Avatar, Badge, EmptyHint } from "@/components/ui/bits";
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
  const sections = available.map(key => ({
    key,
    href: key === "overview" ? root
      : key === "servers" ? `/multiplayer?game=${encodeURIComponent(game.slug)}`
      : key === "controls" || key === "install" ? guideHref(game, key)
      : `${root}?tab=${key}`,
    label: key === "mods" ? modNounFor(game.slug).many
      : key === "install" && isBrowserGame(game) ? "Play" : key,
    count: key === "editions" || key === "mods" ? (
      <span className="game-tab-count">{key === "editions" ? editions.length : gameMods.length}</span>
    ) : (key === "discussion" || key === "reviews") && (
      <Suspense fallback={null}>
        <GameTabCount gameSlug={game.slug} kind={key} />
      </Suspense>
    ),
  }));
  const extras = grouped ? [
    ...answers.filter(a => a.guide && ["fixes", "saves", "requirements"].includes(a.scope.topic))
      .map(({ scope: { topic } }) => ({ key: topic + "-guide", href: root + "/" + topic, label: topic + " guide" })),
    ...(setup?.setup.length ? [{ key: "launch", href: root + "#launch-fixes", label: "Launch settings" }] : []),
    ...(setup?.saves.length ? [{ key: "saves", href: root + "#save-locations", label: "Save locations" }] : []),
    { key: "requirements", href: root + "#system-requirements", label: "System requirements" },
  ] : [];

  // Trailers and the summary belong to Overview and Media; other tabs go straight to their content.
  const showcase = tab === "overview" || tab === "media";
  const actions = (
    <>
      <Suspense fallback={<GameHeroActionsFallback game={game} choosable={choosable} hasBase={hasBase} />}>
        <GameHeroActions game={game} choosable={choosable} hasBase={hasBase} />
      </Suspense>
      {Object.hasOwn(MULTIPLAYER_ADAPTERS, game.slug) && (
        <Link href={`/play-with-friends/${game.slug}`} className="game-tool">
          <Radio aria-hidden /> Play online
        </Link>
      )}
    </>
  );
  // Trailers and screenshots. A game with no media keeps its generated art.
  const media = heroMedia.length > 0 ? (
    <GameHeroMedia key={`${game.slug}-${tab}`} items={heroMedia} title={game.title} cover={game.coverImage} />
  ) : (
    <div className="game-showcase-art"><GameArt game={game} showTitle={false} className="absolute inset-0" /></div>
  );
  const summary = (
    <>
      <div className="game-summary">
        <p className="game-kicker">
          {[developer?.name, game.releaseYear].filter(Boolean).join(" / ")}
        </p>
        <p className="game-lead">{game.tagline}</p>
        <div className="game-tags">
          <LaunchBadge game={game} />
          <Suspense fallback={null}>
            <GameHeroInLibraryBadge slug={game.slug} />
          </Suspense>
          {game.genres.map((g) => (
            <Link key={g} href={`/discover?genre=${encodeURIComponent(g)}`}>
              <Badge tone="outline">{g}</Badge>
            </Link>
          ))}
          {game.platforms.map((platform) => <Badge key={platform} tone="outline">{platform}</Badge>)}
        </div>
        <div className="game-meta">
          <Suspense fallback={null}>
            <GameHeroRatings slug={game.slug} />
          </Suspense>
        </div>
        {panels && (needsPcDisc(game.slug) || isBaseGameRequirement(game.access)) &&
          <p className="text-sm font-semibold">{needsPcDisc(game.slug) ? "Original PC disc required for the base game" : "Requires your own copy or original game files"}</p>}
        {/* On Overview the full list sits right under this card. */}
        {tab !== "overview" && (
          <Suspense fallback={null}>
            <GameEnhancementChips game={game} editions={editions} href={`/games/${game.slug}#playbound-enhancements`} />
          </Suspense>
        )}
        <div className="game-actions">
          {actions}
          <ShareButtons
            url={`${SITE_URL}/games/${game.slug}`}
            title={game.title}
            text={game.tagline}
            kind="game"
            slug={game.slug}
          />
          {panels && game.launcherInstall?.versionCheckStatus === "broken" &&
            <div className="game-actions-note"><InstallHealthNotice game={game} /></div>}
        </div>
        {(activeOffer || historicalOffers.length > 0) && (
          <FreeOfferBanner activeOffer={activeOffer} historicalOffers={historicalOffers} />
        )}
      </div>
      <Suspense fallback={null}>
        <GameIncompatibilityBannerAsync game={game} />
      </Suspense>
    </>
  );

  return (
    <GameLiveProvider key={game.slug} slug={game.slug}>
    <div className="new-game-page game-studio">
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

      {/* ── Heading and tabs ───────────────────────────────────── */}
      <GameHeading
        title={game.title}
        crumbs={[
          { label: "Games", href: "/discover" },
          ...game.genres.slice(0, 1).map(genre => ({ label: genre, href: `/discover?genre=${encodeURIComponent(genre)}` })),
        ]}
      >
        {/* The summary carries the actions on Overview and Media. The other tabs keep them up here. */}
        {!showcase && actions}
        <Link href="/discover" className="game-tool"><LayoutGrid aria-hidden /> Browse games</Link>
      </GameHeading>
      <LegacyControlsAnchor slug={game.slug} active={tab === "controls"} />
      <CatalogNav surface="Game" active={tab} grouped={grouped} items={[...sections, ...extras]} />

      {/* ── Media and summary ──────────────────────────────────── */}
      {/* Overview places these two itself, so its columns can run on below them. */}
      {tab === "media" && (
        <section className="game-showcase">
          {media}
          <div className="game-side">{summary}</div>
        </section>
      )}

      <div className="game-content">
        {tab === "overview" && (
          <OverviewTab
            panels={panels}
            game={game}
            developer={developer}
            editions={editions}
            includeTesting={includeTesting}
            media={media}
            summary={summary}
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
  media,
  summary,
}: {
  game: Game;
  developer: Developer | undefined;
  panels: boolean;
  editions: Edition[];
  includeTesting: boolean;
  media: React.ReactNode;
  summary: React.ReactNode;
}) {
  if (!game) return null;
  const capacity = gameServerCapacity(game.slug, editions);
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

  // The short description introduces the game when there is a longer read to follow it.
  const intro = game.longDescription?.trim() && game.description?.trim() !== game.longDescription.trim() &&
    game.description?.trim() !== game.tagline?.trim() ? game.description?.trim() : undefined;

  return (
    <div className="new-game-overview grid">
      {/* An accepted invite lands here. Shows nothing itself. */}
      <Suspense fallback={null}><AcceptPlayInviteEffect gameSlug={game.slug} /></Suspense>
      <div className="game-main">
        {media}
        <div className="game-story min-w-0">
          <GameEditorial
            game={game}
            weeklyLink={<Suspense fallback={null}><GameWhyIssueLink gameSlug={game.slug} /></Suspense>}
          >
            {(intro || game.features.length > 0) && (
              <section id="about-the-game" className="game-panel">
                <h2>{intro ? "About the game" : "Features"}</h2>
                {intro && <p>{intro}</p>}
                {game.features.length > 0 && (
                  <ul className="game-features">
                    {game.features.map((f) => (
                      <li key={f}><GameFeatureIcon feature={f} /> {f}</li>
                    ))}
                  </ul>
                )}
                <div className="game-links">
                  <Link className="game-tool" href="#system-requirements">System requirements</Link>
                  {!isBrowserGame(game) && <Link className="game-tool" href={guideHref(game, "install")}>How to install</Link>}
                  {hasControls(game.controls) && <Link className="game-tool" href={guideHref(game, "controls")}>Controls</Link>}
                </div>
              </section>
            )}
          </GameEditorial>

          {(game.bestFor?.length || game.notFor?.length) && (
            <section id="player-fit" className="game-panel game-fit">
              <h2>Who it&apos;s for</h2>
              {game.bestFor?.length ? (
                    <>
                      <p className="game-kicker">Great if you want</p>
                      <ul>{game.bestFor.map((item) => <li key={item}>{item}</li>)}</ul>
                    </>
                  ) : null}
                  {game.notFor?.length ? (
                    <>
                      <p className="game-kicker">Look elsewhere if</p>
                      <ul>{game.notFor.map((item) => <li key={item}>{item}</li>)}</ul>
                    </>
                  ) : null}
            </section>
          )}

          <OverviewDescription
            title={game.title}
            heading={intro ? "The long read" : undefined}
            text={game.longDescription || game.description}
            summaries={[intro, game.tagline, game.whyWePickedIt, game.thatOneThing, game.qualityBar?.verdict, game.verdictHighlight]}
          />
        </div>
      </div>
      <div className="game-side">
        {summary}
        {/* What the launcher adds to this game: cloud saves, Connect, fixes,
            controller setup. Each claim comes from the data the launcher acts
            on (see lib/launcherEnhancements.ts); renders nothing when the
            launcher does nothing special for this game. */}
        <Suspense fallback={null}>
          <GameEnhancementsSection game={game} editions={editions} />
        </Suspense>
        {supportsMultiplayer(game) && <GameMultiplayerSection gameSlug={game.slug} />}
        <aside className="game-aside min-w-0">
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
              ...(!panels && game.platforms.length ? [["Platforms", game.platforms.join(", ")]] : []),
              ...(!panels && game.sizeMB > 0 ? [["Download size", game.sizeMB >= 1000 ? `${(game.sizeMB / 1000).toFixed(1)} GB` : `${game.sizeMB} MB`]] : []),
              ...(capacity ? [["Max players per server", capacity.label]] : []),
              ["Launch", game.launchMethods.map((m) => (m === "install" ? "Install" : m === "server" ? "Dedicated Servers" : "Browser")).join(" · ")],
              ...(game.steamDeck ? [["Steam Deck", "Compatible"]] : []),
              ...(game.engine ? [["Engine", game.engine]] : []),
            ].map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-muted-foreground">{k}</span>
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
          <ObservedActivity slug={game.slug} />
          {hasCheckins(game.slug) && <GameCheckin key={game.slug} slug={game.slug} />}
          <CompletionTimes gameSlug={game.slug} />
          <Suspense fallback={<GameActivityAsideFallback />}>
            <GameActivityAside gameSlug={game.slug} />
          </Suspense>
          <GameActivity slug={game.slug} />
          <Suspense fallback={null}>
            <GameUpcomingEvents gameSlug={game.slug} />
          </Suspense>
          <Suspense fallback={null}>
            <GameCommerceSection game={game} affiliates={affiliates} />
          </Suspense>
          <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-muted/40" />}>
            <GameCommunityAside game={game} />
          </Suspense>
          {game.tags.length > 0 && (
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
          )}
          <Suspense fallback={null}>
            <GameFeaturingAside gameSlug={game.slug} />
          </Suspense>
        </aside>
      </div>
      <div className="game-depth min-w-0">
        {panels && <GameDecision game={game} editions={editions} />}
        {unlocks ? <MasterCopyUnlocks game={game} unlocks={unlocks} affiliates={affiliates} /> : null}


        {unlocks && (unlocks.editions.length > 0 || (unlocks.standaloneEditions?.length ?? 0) > 0) ? null : (
          <Suspense fallback={<EditionsSectionFallback game={game} editions={editions} />}>
            <GameEditionsBlock game={game} editions={editions} />
          </Suspense>
        )}

        <SystemRequirements game={game} showDetails={panels} />
        {supportsMultiplayer(game) && (
          <Suspense fallback={null}>
            <PlayTogetherPanel game={game} editions={editions} />
          </Suspense>
        )}

        <ReviewedAnswers game={game} editions={editions} />
        <GameSoundtrack title={game.title} soundtrack={game.soundtrack} />

        {/* Question-shaped headings that mirror real queries. Paired with
            FAQPage schema, this is the highest-yield block for AI citation. */}
        {game.faq?.length ? (
          <section>
            <h2 className="text-lg font-bold">
              Frequently asked questions about {game.title}
            </h2>
            <div className="game-faq mt-3 grid gap-px overflow-hidden rounded-2xl border border-border bg-border">
              {game.faq.map((item) => (
                <div key={item.q} className="bg-card p-5">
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

        <Suspense fallback={null}>
          <CompatibleGearList gameSlug={game.slug} gameTitle={game.title} />
        </Suspense>

        <Suspense fallback={<GameSimilarFallback />}>
          <GameSimilarBlock game={game} />
        </Suspense>
      </div>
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
                      <Play className="size-3" /> Play {game.title}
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
                {g.username}<MultiPassBadge name={g.username}/> · {new Date(g.createdAt).toLocaleDateString()}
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
