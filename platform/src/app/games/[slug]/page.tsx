import { DetailRow } from "@/components/catalog/GameStorySections";
import { PlayerFit, GameQuestions } from "@/components/catalog/GameStorySections";
import { withPartyEligibility } from "@/lib/multiplayer/catalogParty";
import { GuideList } from "@/components/guides/GuideList";
import { GameEditorial } from "@/components/catalog/GameEditorial";
import { OverviewDescription } from "@/components/catalog/OverviewDescription";
import { missions } from "../../../../public/library-owned/campaignSamples.mjs";
import { PlayFirstWhenOpen } from "@/components/events/CampaignDesk";
import { answersFor } from "@/lib/publicFacts/store";
import { isBaseGameRequirement } from "@/lib/access/resolver";
import { ObservedActivity } from "@/components/catalog/ObservedActivity";
import { gameServerCapacity } from "@/lib/gameHost/serverCapacity";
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
import { notFound, permanentRedirect } from "next/navigation";
import { gamePageSession } from "./session";
import { Newspaper, Wrench } from "@/components/icons";
import Review from "@/lib/models/Review";
import GuidePost from "@/lib/models/GuidePost";
import { fetchGithubReleases } from "@/lib/github";
import { getGame, canonicalSlugFor } from "@/lib/catalog";
import { isTestingGameStatus } from "@/lib/catalogStatus";
import { listUnlockedByMaster } from "@/lib/masterCopy";
import { getDeveloper } from "@/lib/developers";
import { latestModified, gamePageModified } from "@/lib/pageModified";
import { listPublicEditionsForGame, hasChoosableEditions } from "@/lib/editions";
import { isAlternateEdition } from "@/lib/editionTypes";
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
import { GameSaves } from "@/components/catalog/GameSaves";
import { SystemRequirements } from "@/components/catalog/SystemRequirements";
import { ReviewList } from "@/components/reviews/ReviewList";
import { EditorialReviewList, RatingBadges, RatingsSummary } from "@/components/reviews/Ratings";
import { getRatings } from "@/lib/ratingsData";
import { boardTopics, type BoardQuery } from "@/lib/discussion/board";
import { safeQuery } from "@/lib/catalogPageQuery";
import { DiscussionBoard } from "@/components/discussion/DiscussionBoard";
import { GameUpcomingEvents } from "@/components/events/GameUpcomingEvents";
import { GameHeading } from "@/components/catalog/GameHeading";
import { CatalogModsShelf } from "@/components/catalog/CatalogModsShelf";
import { GameCircle } from "@/components/catalog/GameCircle";
import { CatalogNav } from "@/components/catalog/CatalogNav";
import { visibleCategories } from "@/lib/discussion/categories";
import { resolvedGameUgcFilter } from "@/lib/gameUgcScope";
import { withOutboundUtm } from "@/lib/utm";
import { AcceptPlayInviteEffect } from "@/components/friends/AcceptPlayInviteEffect";
import { GameMultiplayerSection } from "@/components/GameMultiplayerSection";
import { GameAdminStatusBar } from "@/components/game/GameAdminStatusBar";
import { canViewAdmin } from "@/lib/adminAccess";
import { supportsController } from "@/lib/controller/support";
import { editionSupportsPartyPlay, supportsMultiplayer } from "@/lib/multiplayer/support";
import { Avatar, Badge, EmptyHint } from "@/components/ui/bits";
import { modsForGame } from "@/lib/mods";
import { MasterCopyUnlocks } from "@/components/MasterCopyUnlocks";
import { getStoreAffiliateMap } from "@/lib/commerce/affiliates";
import { FreeOfferBanner } from "@/components/FreeOfferBanner";
import { offersForGame } from "@/lib/freeOffers/service";
import { GameInstallContent } from "@/components/GameInstallContent";
import { InstallHealthNotice } from "@/components/InstallHealthNotice";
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
import { canAccessTesting } from "@/lib/requestIncludesTesting";
import { availableComparisonsFeaturing } from "@/lib/comparisonsAvailable";
import { withAccurateMultiplayerFaq } from "@/lib/multiplayerFaq";
import { alternativePages } from "@/lib/data/alternatives";
import { heroMediaItems } from "@/lib/mediaEmbed";
import { GameHeroMedia } from "@/components/GameHeroMedia";
import { LegacyControlsAnchor } from "./ControlTypeSwitcher";
import { GameControlsContent } from "./GameControlsContent";
import { GameEnhancementChips, GameEnhancementsSection } from "@/components/GameEnhancements";
import { deriveInstallSteps, deriveFaq } from "@/lib/enrich";
import {
  GameCommerceSection,
  GameEditionsBlock,
  GameFeaturingAside,
  GameHeroActions,
  GameHeroPartyButton,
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
 * Overview, Editions, Mods, Controls, Install, Reviews, Achievements, then the
 * rest. There is no Media tab: the hero shows every trailer and screenshot, and
 * old ?tab=media links open the Overview. The launcher's game page uses the same order
 * (launcher/renderer/views/detail.js). Servers is a link to the filtered
 * server browser, not a tab, but it takes its place in the same row.
 */
const GAME_NAV_ORDER = [
  "overview",
  "editions",
  "mods",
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

async function GamePageFrame({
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
  const parentGame = await getGame(slug, { includeTesting });
  if (!parentGame) {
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
  // Trailers and screenshots for the hero reel — ordered
  // videos-first. Empty for a game with no media, which is
  // what keeps the generated-art hero for those.
  const heroMedia = heroMediaItems(parentGame.videos, parentGame.screenshots);

  // Critical path only: developer + editions for hero chooser and static schema.
  const editionList = listPublicEditionsForGame(parentGame);
  const [developer, editions, gameMods, gameOffers, answers] = await Promise.all([
    getDeveloper(parentGame.developerSlug),
    editionList,
    // Use the same scoped list for the count, overview and dedicated tab.
    modsForGame(parentGame.slug, { includeTesting }),
    offersForGame(parentGame.slug),
    editionList.then(editions => answersFor({ game: parentGame, editions })),
  ]);
  const game = withPartyEligibility(parentGame, editions);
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
      case "controls":
        // A sourced setup guide can help players even before default bindings are verified.
        return (
          hasControls(game.controls) ||
          Boolean(game.controls?.unlistedControllerSource && game.controls.notes?.trim())
        );
      case "servers":
        return !!game.partyLaunchable || supportsMultiplayer(game) || hasServerBrowser(game.slug);
      case "news":
        return Boolean(game.githubRepo);
      default:
        return true;
    }
  });
  const sections = available.map(key => ({
    key,
    href: key === "overview" ? root
      : key === "servers" ? `${root}#lobby`
      : key === "controls" || key === "install" ? guideHref(game, key)
      : `${root}?tab=${key}`,
    label: key === "servers" ? "Play Online" : key === "mods" ? modNounFor(game.slug).many
      : key === "install" && isBrowserGame(game) ? "Play" : key,
    count: key === "editions" || key === "mods" ? (
      <span className="game-tab-count">{key === "editions" ? editions.filter(isAlternateEdition).length : gameMods.length}</span>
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

  // Trailers and the summary belong to Overview; other tabs go straight to their content.
  const showcase = tab === "overview";
  const actions = (
    <>
      <Suspense fallback={<GameHeroActionsFallback game={game} choosable={choosable} hasBase={hasBase} />}>
        <GameHeroActions game={game} choosable={choosable} hasBase={hasBase} editions={showcase ? editions : []} />
      </Suspense>
    </>
  );
  // Trailers and screenshots. A game with no media keeps its generated art.
  const media = heroMedia.length > 0 || game.linkedArt?.wide || game.linkedArt?.arcade ? (
    <GameHeroMedia
      key={game.slug}
      items={heroMedia}
      wide={game.linkedArt?.wide}
      arcade={game.linkedArt?.arcade}
      scene={game.linkedArt?.scene}
      logo={game.linkedArt?.logo}
      logoBackdrop={game.linkedArt?.logoBackdrop}
      title={game.title}
      cover={game.coverImage}
    />
  ) : (
    <div className="game-showcase-art"><GameArt game={game} showTitle={false} className="absolute inset-0" /></div>
  );
  const summary = (
    <>
      <div className="game-summary">
        <p className="game-lead">{game.tagline}</p>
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
          {panels && game.launcherInstall?.versionCheckStatus === "broken" &&
            <div className="game-actions-note"><InstallHealthNotice game={game} /></div>}
        </div>
        <details className="desk-specs"><summary>Features &amp; platforms</summary>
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
        {tab === "overview" && game.features.length > 0 && (
          <ul className="game-features" aria-label="Game features">
            {game.features.map((feature) => (
              <li key={feature}><GameFeatureIcon feature={feature} /> {feature}</li>
            ))}
          </ul>
        )}
        </details>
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
    <div className="new-game-page game-studio play-desk">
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
        artwork={parentGame.screenshots?.find(Boolean) || game.coverImage}
        meta={<>{developer && <Link href={"/developers/"+developer.slug}>{developer.name}</Link>}{game.releaseYear ? <span>{game.releaseYear}</span> : null}{game.genres.slice(0,2).map(g=><Link key={g} href={"/discover?genre="+encodeURIComponent(g)}>{g}</Link>)}</>}
        title={game.title}
        crumbs={[
          { label: "Games", href: "/discover" },
          ...game.genres.slice(0, 1).map(genre => ({ label: genre, href: `/discover?genre=${encodeURIComponent(genre)}` })),
        ]}
      >
        {/* The summary carries the actions on Overview and Media. The other tabs keep them up here. */}
        {!showcase && actions}
          <ShareButtons
            url={`${SITE_URL}/games/${game.slug}`}
            title={game.title}
            text={game.tagline}
            kind="game"
            slug={game.slug}
          />
      </GameHeading>
      <LegacyControlsAnchor slug={game.slug} active={tab === "controls"} />
      <CatalogNav surface="Game" active={tab} grouped={grouped} items={[...sections, ...extras, ...(game.soundtrack ? [{key: "soundtrack", href: root + "#soundtrack"}] : [])]} />

      <div className="game-content">
        {tab === "overview" && (
          <OverviewTab
            mods={gameMods}
            userId={session?.user?.id}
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
            <ModsTab game={game} mods={gameMods} userId={session?.user?.id} />
          </Suspense>
        )}
        {tab === "guides" && (
          <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted/40" />}>
            <GuidesTabAsync gameSlug={game.slug} account={session?.user?.id} />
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
            <ReviewsTabAsync artwork={game.screenshots?.[0] || game.coverImage || undefined} gameSlug={game.slug} isSignedIn={signedIn} editions={editions} />
          </Suspense>
        )}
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
  );
}

export default function GamePage(props: GamePageProps) {
  return <GamePageFrame {...props} />;
}

/* ────────────────────────── Tabs ────────────────────────── */

async function OverviewTab({
  mods,
  userId,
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
  userId?: string;
  mods: Awaited<ReturnType<typeof modsForGame>>;
  editions: Edition[];
  includeTesting: boolean;
  media: React.ReactNode;
  summary: React.ReactNode;
}) {
  if (!game) return null;
  const capacity = gameServerCapacity(game.slug, editions);
  const campaign = missions.find(card => card.slug === game.slug);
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

  const pad = game.controls?.schemes?.find(s => s.scheme === "controller");
  const controller = game.hasControllerSupport ?? pad?.supported ?? (supportsController(game) || undefined);
  const padEditions = editions.filter(e => !e.virtual && supportsController(e));
  const mpEditions = editions.filter(e => !e.virtual && editionSupportsPartyPlay(e));
  const multi = supportsMultiplayer(game);
  const editionLinks = (items: Edition[]) => items.map(e =>
    <Link key={e.slug} href={"/games/"+game.slug+"/editions/"+e.slug}>{e.name}</Link>);
  return (
    <div className="new-game-overview grid">
      {/* An accepted invite lands here. Shows nothing itself. */}
      <Suspense fallback={null}><AcceptPlayInviteEffect gameSlug={game.slug} /></Suspense>
      <div className="game-main">
        {media}
        <div className="game-story min-w-0">
          {/* What the launcher adds to this game: cloud saves, Connect, fixes,
              controller setup. Each claim comes from the data the launcher acts
              on (see lib/launcherEnhancements.ts); renders nothing when the
              launcher does nothing special for this game. */}
          <Suspense fallback={null}>
            <GameEnhancementsSection game={game} editions={editions} />
          </Suspense>
          <GameEditorial artwork={game.screenshots?.find(Boolean) || game.coverImage || undefined}
            game={game}
            weeklyLink={<Suspense fallback={null}><GameWhyIssueLink gameSlug={game.slug} /></Suspense>}
          >
            <PlayerFit id="player-fit" bestFor={game.bestFor} notFor={game.notFor} />
            <Suspense fallback={<EditionsSectionFallback game={game} editions={editions} />}>
              <GameEditionsBlock game={game} editions={editions} />
            </Suspense>
            <Suspense fallback={null}><ModsTab game={game} mods={mods} userId={userId} compact /></Suspense>
            <OverviewDescription
              title={game.title}
              text={game.longDescription || game.description}
              summaries={[game.tagline, game.thatOneThing, game.qualityBar?.verdict, game.verdictHighlight]}
            >
              <div className="pb-story-links">
                <a href="#system-requirements">Performance on your PC</a>
                <Link href={guideHref(game, "install")}>How to play</Link>
                {(hasControls(game.controls) || (game.controls?.unlistedControllerSource && game.controls.notes?.trim())) &&
                  <Link href={guideHref(game, "controls")}>Controls</Link>}
                {game.soundtrack && <a href="#soundtrack">Soundtrack</a>}
              </div>
            </OverviewDescription>
          </GameEditorial>
          {unlocks ? <MasterCopyUnlocks game={game} unlocks={unlocks} affiliates={affiliates} /> : null}
          <ReviewedAnswers game={game} editions={editions} />
          {/* Question-shaped headings that mirror real queries. Paired with
              FAQPage schema, this is the highest-yield block for AI citation. */}
          <GameQuestions items={game.faq} />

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
                      {name}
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
                      {c.title}
                    </Link>
                  </li>
                ))}
                {relatedAlternatives.map((p) => (
                  <li key={p.slug}>
                    <Link
                      href={`/alternatives/${p.slug}`}
                      className="block rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-semibold transition-colors hover:border-primary/40"
                    >
                      {p.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Suspense fallback={null}>
            <CompatibleGearList gameSlug={game.slug} gameTitle={game.title} />
          </Suspense>
        </div>
      </div>
      <div className="game-side">
        {summary}
        <GameCircle key={game.slug} slug={game.slug} name={game.title} online={!!game.partyLaunchable || supportsMultiplayer(game) || hasServerBrowser(game.slug)} party={!!game.partyLaunchable} directory={process.env.PLAYBOUND_ROOMS_READ==="1"&&process.env.PLAYBOUND_ROOMS_WEB==="1"}>
          {supportsMultiplayer(game) && <GameMultiplayerSection gameSlug={game.slug} compact roomOffers={process.env.PLAYBOUND_ROOM_OFFERS === "1"} />}
        </GameCircle>
        {campaign && <PlayFirstWhenOpen card={campaign} heading={campaign.title + " campaign"} />}
        <GameActivity slug={game.slug} estimates={<CompletionTimes gameSlug={game.slug} />} />

        <Suspense fallback={null}><GameHeroPartyButton game={game} phone /></Suspense>
        <aside className="game-aside min-w-0">
          <SystemRequirements game={game} showDetails={panels} />
          <section className="game-panel pb-facts">
            <h2>Game details</h2>
            <DetailRow label="About this release" value={game.releaseYear || "Unknown"}>
            {[
              ["Release year", game.releaseYear ? String(game.releaseYear) : "Unknown"],
              ...(game.publishedAt ? [["Released on PlayBound", new Date(game.publishedAt).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })]] : []),
              ["License", game.license],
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
              Official website
            </a>
            </DetailRow>
            <DetailRow label="Multiplayer" value={capacity?.label || (multi ? "Multiplayer" : mpEditions[0]?.name || "Single-player")}>
              {capacity ? "Max players per server · " + capacity.label : multi ? "This game supports multiplayer." : "The base game is for one player."}
              {editionLinks(mpEditions)}
              {game.partyLaunchable && <Link href={"/friends?game="+game.slug}>Start a party</Link>}
            </DetailRow>
            {(controller != null || padEditions.length > 0) && <DetailRow label="Controller" value={controller ? "Supported" : padEditions[0]?.name || "No native support"}>
              {pad?.notes || (controller ? "Check the input layout for this release." : padEditions.length ? "Controller support is available in these editions." : "Use the default game controls.")}
              {editionLinks(padEditions)}
              {game.controls && <Link href={"?tab=controls"}>View controls</Link>}
            </DetailRow>}
            {!!game.platforms.length && <DetailRow label="Platforms" value={game.platforms.join(", ")}>
              Base game · {game.platforms.join(", ")}
              {editions.map(e => !e.virtual && e.platforms?.length ? <p key={e.slug}>{e.name} · {e.platforms.join(", ")}</p> : null)}
            </DetailRow>}
            {game.sizeMB > 0 && <DetailRow label="Storage" value={game.sizeMB >= 1000 ? (game.sizeMB / 1000).toFixed(1)+" GB" : game.sizeMB+" MB"}>
              Base download size. Installed files, saves and mods may need extra space.
              {game.systemRequirements?.min && <a href="#system-requirements">System requirements</a>}
            </DetailRow>}
            <DetailRow label="Save files" value={editions.length ? "By edition" : "Locations"}>
              <GameSaves game={game} />
            </DetailRow>
          </section>
          {panels && <GameDecision game={game} editions={editions} compact />}
          <GameSoundtrack title={game.title} soundtrack={game.soundtrack} />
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
          <ObservedActivity slug={game.slug} />
          {hasCheckins(game.slug) && <GameCheckin key={game.slug} slug={game.slug} />}

          <Suspense fallback={null}>
            <GameUpcomingEvents gameSlug={game.slug} />
          </Suspense>
          <Suspense fallback={null}>
            <GameCommerceSection game={game} affiliates={affiliates} />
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
        <div id="game-picks" /><div className="pb-pick-fallback"><Suspense fallback={<GameSimilarFallback />}>
          <GameSimilarBlock game={game} />
        </Suspense></div>
      </div>
    </div>
  );
}

function EditionsSectionFallback({ game, editions }: { game: Game; editions: Edition[] }) {
  // Show editions immediately without waiting on live player counts.
  return <EditionsSection game={game} editions={editions} />;
}

function ModsTab({ game, mods, userId, compact }: {
  game: Game;
  mods: Awaited<ReturnType<typeof modsForGame>>;
  userId?: string;
  compact?: boolean;
}) {
  if (mods.length === 0) {
    if (compact) return null;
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
    <section className="game-panel pb-mod-shelf">
      <div>
        <h2 className="text-lg font-bold">{modNounFor(game.slug).many.replace(/^./, (c) => c.toUpperCase())} for {game.title}</h2>
        {game.slug === "visual-pinball-x" && <p className="mt-1 text-sm text-muted-foreground">Install a table with the PlayBound Launcher and Play opens it straight in Visual Pinball X. Tables download from the creator’s page on VPForums; the first time, sign in with a free VPForums account.</p>}
      </div>
      <CatalogModsShelf game={game} mods={mods} userId={userId} />
    </section>
  );
}

async function GuidesTabAsync({
  gameSlug,
  account,
}: {
  gameSlug: string;
  account?: string;
}) {
  const items = await safeQuery(
    async () =>
      GuidePost.find({ gameSlug, ...await resolvedGameUgcFilter(gameSlug) })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
    []
  );
  return <><TelemetryOnce event="guide_viewed" properties={{ gameSlug }} />
    <GuideList gameSlug={gameSlug} account={account} items={items} /></>;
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
  artwork,
  gameSlug,
  isSignedIn,
  editions,
}: {
  artwork?: string;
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
      <RatingsSummary artwork={artwork} ratings={ratings} subject="this game" />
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

async function DiscussionTabSection({
  game,
  isSignedIn,
  query,
}: {
  game: Game;
  isSignedIn: boolean;
  query: BoardQuery;
}) {
  const categories = visibleCategories(game);
  const { topics, pinned } = await boardTopics({
    gameSlug: game.slug,
    ...await resolvedGameUgcFilter(game.slug),
  }, query);

  return (
    <DiscussionBoard
      gameSlug={game.slug}
      gameTitle={game.title}
      isSignedIn={isSignedIn}
      categories={categories}
      topics={topics}
      pinned={pinned}
      communityLinks={game.communityLinks}
      query={query}
    />
  );
}
