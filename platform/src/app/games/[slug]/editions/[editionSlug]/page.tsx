import { Suspense } from "react";
import { SendToPC } from "@/components/launch/SendToPC";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import {mayPlay} from "@/lib/multiPass/access";
import {MultiPassMark} from "@/components/MultiPassBadge";
import {PartyAccess} from "@/components/PartyAccess";
import { editionServerCapacity } from "@/lib/gameHost/serverCapacity";
import {editionSupportsPartyPlay} from "@/lib/multiplayer/support";
import {gameAccessTiers,tierFor} from "@/lib/access/tiers";
import {isBaseRelease} from "@/lib/editionInstalled";
import {MultiPassBadge} from "@/components/MultiPassBadge";
import { OverviewDescription } from "@/components/catalog/OverviewDescription";
import { EditionControls } from "@/components/catalog/EditionControls";
import { ReviewedAnswers } from "@/components/catalog/ReviewedAnswers";
import { factsEnabled } from "@/lib/publicFacts";
import { EditionDecision } from "@/components/catalog/DecisionPanel";
import { downloadSize } from "@/lib/downloadSize";
import { verifiedVideos } from "@/lib/videoMetadata";
import { GameActivity } from "@/components/GameActivity";
import { CompletionTimes } from "@/components/CompletionTimes";
import { GameSoundtrack } from "@/components/GameSoundtrack";
import Link from "next/link";
import { ShareButtons } from "@/components/ShareButtons";
import { SITE_URL } from "@/lib/site";
import { notFound, permanentRedirect } from "next/navigation";
import {
  BookOpen,
  ChevronDown,
  Globe,
  Languages,
  MessagesSquare,
  Newspaper,
  ScrollText,
  Server,
  Wrench,
} from "@/components/icons";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import Review from "@/lib/models/Review";
import GuidePost from "@/lib/models/GuidePost";
import DiscussionTopic from "@/lib/models/DiscussionTopic";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { PlayCta } from "@/components/GameCard";
import { ReviewList, type ReviewItem } from "@/components/reviews/ReviewList";
import { EditorialReviewList, RatingBadges, RatingsSummary } from "@/components/reviews/Ratings";
import { getRatings } from "@/lib/ratingsData";
import { ContentForm } from "@/components/ContentForm";
import { boardTopics, type BoardQuery } from "@/lib/discussion/board";
import { safeQuery } from "@/lib/catalogPageQuery";
import { DiscussionBoard } from "@/components/discussion/DiscussionBoard";
import { GameHeading } from "@/components/catalog/GameHeading";
import { CatalogModsShelf } from "@/components/catalog/CatalogModsShelf";
import { GameCircle } from "@/components/catalog/GameCircle";
import { CatalogNav } from "@/components/catalog/CatalogNav";
import { visibleCategories } from "@/lib/discussion/categories";
import { editionScopedUgcFilter } from "@/lib/ugcTarget";
import { canonicalSlugFor, getGame } from "@/lib/catalog";
import { getEditionBySlug, listEditionsForGame, editionTelemetryProps } from "@/lib/editions";
import { resolveInstallAction, resolveSecondaryActions } from "@/lib/editionInstall";
import { INSTALL_METHOD_LABELS, VERIFICATION_DESCRIPTIONS, isAlternateEdition } from "@/lib/editionTypes";
import type { Edition } from "@/lib/editionTypes";
import type { Game } from "@/lib/data/types";
import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import { pageMetadata, privateMetadata, editionTitleOptions, editionDescription } from "@/lib/seo";
import { withOutboundUtm } from "@/lib/utm";
import { GameArt } from "@/components/GameArt";
import { GameFeatureIcon } from "@/components/GameFeatureIcon";
import { SectionHeader } from "@/components/ui/bits";
import { GameEnhancementChips, GameEnhancementsSection } from "@/components/GameEnhancements";
import { Badge, EmptyHint } from "@/components/ui/bits";
import { JsonLd, graph, breadcrumbSchema, faqSchema, gameId } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";
import { editionPagePath, retiredEditionRedirect } from "@/lib/editionRedirects";
import { withPageQuery } from "@/lib/pagePaths";
import { TelemetryOnce } from "@/components/TelemetryOnce";
import { EditionLibraryButton } from "@/components/EditionLibraryButton";
import { GetGameCta } from "@/components/GameCommerce";
import { bestPurchase } from "@/lib/access/offers";
import { gameRequiresPurchase } from "@/lib/access/resolver";
import { getStoreAffiliateMap } from "@/lib/commerce/affiliates";
import { editionInstalledFrom, baseInstalledFrom, baseReleaseSlugs, editionNeedsBase, hasIndependentInstaller, externalPrerequisite } from "@/lib/editionInstalled";
import {
  EditionInstallButton,
  EditionInstallSteps,
} from "@/components/editions/EditionInstallButton";
import {
  EditionStatusBadge,
  EditionTypeBadge,
  VerificationBadge,
} from "@/components/editions/EditionBadges";
import { EditionCard } from "@/components/editions/EditionCard";
import { getEditionLiveStats, type EntityLiveStats } from "@/lib/liveActivity";
import { ActivityStatsCard } from "@/components/ActivityStatsCard";
import { modsForEdition } from "@/lib/mods";
import { heroMediaItems } from "@/lib/mediaEmbed";
import { GameHeroMedia } from "@/components/GameHeroMedia";
import { GameSaves } from "@/components/catalog/GameSaves";
import { SystemRequirements } from "@/components/catalog/SystemRequirements";
import { verificationPending } from "@/lib/editionTypes";
import { editionOptions } from "@/lib/publicFacts/readiness";

type Params = Promise<{ slug: string; editionSlug: string }>;

/**
 * Same fixed order as the game page subnav (Overview, Editions, Mods,
 * Controls, Install, Reviews, Achievements, then the rest), minus the tabs an
 * edition page does not have. Servers is a link, not a tab.
 */
const EDITION_NAV_ORDER = [
  "overview",
  "mods",
  "install",
  "reviews",
  "achievements",
  "servers",
  "guides",
  "news",
  "discussion",
] as const;
type NavKey = (typeof EDITION_NAV_ORDER)[number];

const tabs = EDITION_NAV_ORDER.filter((k): k is Exclude<NavKey, "servers"> => k !== "servers");
type Tab = Exclude<NavKey, "servers">;

/** Servers deep-link with edition gameType filter when the browser supports it. */
function serversHref(gameSlug: string, editionSlug: string) {
  return `/multiplayer?game=${encodeURIComponent(gameSlug)}&edition=${encodeURIComponent(editionSlug)}`;
}

export async function generateMetadata({ params, searchParams }: {
  params: Params;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, editionSlug } = await params;
  const includeTesting = await viewerCanSeeTesting();
  const game = await getGame(slug, { includeTesting });
  if (!game) {
    // A renamed game redirects from the page body; anything else is a real 404.
    // Raised here, before the loading skeleton streams, so crawlers get a 404
    // status rather than a 200 whose visible content is the skeleton.
    const canonical = await canonicalSlugFor(slug);
    if (canonical) permanentRedirect(withPageQuery(`/games/${canonical}/editions/${editionSlug}`, await searchParams));
    notFound();
  }

  const edition = await getEditionBySlug(game, editionSlug, { includeHidden: includeTesting });
  if (!edition) {
    // Retired editions send their old URL to the edition that replaced them.
    const moved = retiredEditionRedirect(game.slug, editionSlug);
    if (moved) permanentRedirect(withPageQuery(moved, await searchParams));
    notFound();
  }

  // Unlisted editions stay reachable by URL but must not be indexed.
  if (edition.visibility !== "public" || game.status === "testing" || game.status === "ready") {
    return privateMetadata(`${edition.name} · ${game.title}`);
  }

  // Use the same redirect in metadata and content. Partial prerendering may
  // serialize it as an instant HTML redirect after streaming its shell.
  // Only generated editions collapse; stored official/store/community releases
  // retain their own pages.
  const canonicalPath = editionPagePath(game.slug, edition);
  if (canonicalPath !== `/games/${game.slug}/editions/${editionSlug}`) {
    permanentRedirect(withPageQuery(canonicalPath, await searchParams));
  }

  return pageMetadata({
    title: editionTitleOptions(edition, game),
    description: editionDescription(edition, game),
    path: canonicalPath,
    imageAlt: edition.branding.heroImage ? `${game.title} — ${edition.name} artwork` : game.coverImage ? `${game.title} cover art` : undefined,
    images: edition.branding.heroImage
      ? [edition.branding.heroImage]
      : game.coverImage
        ? [game.coverImage]
        : undefined,
  });
}

export default function EditionPage(props:Parameters<typeof EditionContent>[0]) {
  return <Suspense fallback={<div role="status" className="game-panel">Loading edition…</div>}><EditionContent {...props}/></Suspense>;
}

async function EditionContent({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{
    tab?: string;
    category?: string;
    sort?: string;
    filter?: string;
    q?: string;
  }>;
}) {
  const { slug, editionSlug } = await params;
  const sp = await searchParams;
  const { tab: rawTab } = sp;
  const includeTesting = await viewerCanSeeTesting();
  const game = await getGame(slug, { includeTesting });

  if (!game) {
    // Follow a game rename rather than 404ing every indexed edition URL.
    const canonical = await canonicalSlugFor(slug);
    if (canonical) {
      permanentRedirect(withPageQuery(`/games/${canonical}/editions/${editionSlug}`, sp));
    }
    notFound();
  }

  const edition = await getEditionBySlug(game, editionSlug, { includeHidden: includeTesting });
  if (!edition) {
    const moved = retiredEditionRedirect(game.slug, editionSlug);
    if (moved) permanentRedirect(withPageQuery(moved, sp));
    notFound();
  }
  const pageBase = editionPagePath(game.slug, edition);
  if (pageBase !== `/games/${game.slug}/editions/${editionSlug}`) {
    permanentRedirect(withPageQuery(pageBase, sp));
  }

  const tab: Tab = tabs.includes(rawTab as Tab) ? (rawTab as Tab) : "overview";
  const action = resolveInstallAction(edition);
  const secondary = resolveSecondaryActions(edition);
  const telemetryProps = editionTelemetryProps(game, edition);
  // Activity is optional; a Mongo pool timeout must not turn an otherwise
  // available edition page into a 5xx response for visitors or crawlers.
  const liveStats = await getEditionLiveStats(game.slug, edition.slug).catch((error) => {
    console.warn("Edition activity unavailable:", error);
    return null;
  });
  const session = await getServerSession(authOptions);

  const ugcScope = editionScopedUgcFilter(edition.slug);
  // Base-game edition: outlet reviews of the base game are the game's own.
  const ratings = await getRatings(game.slug, edition.slug, { baseGame: Boolean(edition.virtual) });

  const [discussionCount, reviewCount, installState, isSavedEdition, allEditions] = await Promise.all([
    safeQuery(
      () =>
        DiscussionTopic.countDocuments({
          gameSlug: game.slug,
          ...ugcScope,
          status: { $ne: "removed" },
        }),
      0
    ),
    safeQuery(
      () => Review.countDocuments({ gameSlug: game.slug, ...ugcScope }),
      0
    ),
    session?.user?.id
      ? safeQuery(
          async () => {
            const entry = await LibraryEntry.findOne({
              userId: session.user.id,
              gameSlug: game.slug,
              installed: true,
              platform: { $in: ["desktop", null] },
            })
              .select("editionSlug installedEditions")
              .lean<{ editionSlug?: string | null; installedEditions?: string[] }>();
            return { entry, editionInstalled: editionInstalledFrom(entry, { ...edition, isDefault: false }) };
          },
          { entry: null, editionInstalled: false }
        )
      : Promise.resolve({ entry: null, editionInstalled: false }),
    // Added to the library without being installed (savedEditions).
    session?.user?.id
      ? safeQuery(
          async () =>
            Boolean(
              await LibraryEntry.findOne({
                userId: session.user.id,
                gameSlug: game.slug,
                savedEditions: edition.slug,
              }).lean()
            ),
          false
        )
      : Promise.resolve(false),
    listEditionsForGame(game),
  ]);

  const needsBase = editionNeedsBase(edition);
  const requiredSlug = externalPrerequisite(edition);
  const requiredGame = requiredSlug ? await getGame(requiredSlug, { includeTesting }) : game;
  const requiredTitle = requiredGame?.title ?? requiredSlug ?? game.title;
  const isInstalled = installState.editionInstalled;
  const missingBase = needsBase && !baseInstalledFrom(installState.entry, baseReleaseSlugs(allEditions));
  const prerequisite = missingBase ? (
    <div className="w-full rounded-xl border border-border bg-card p-4 text-sm text-foreground">
      <p className="font-bold">{game.title} is required</p>
      <p className="my-2 text-muted-foreground">
        Install the base game first. If it’s already installed, use Add to Library on the game page to locate it in PlayBound, then refresh this page.
      </p>
      <Link href={`/games/${game.slug}`} className="inline-flex rounded-full bg-primary px-5 py-2.5 font-bold text-primary-foreground">
        Go to {game.title}
      </Link>
    </div>
  ) : null;
  const baseGameBuy =
    !isInstalled && missingBase && gameRequiresPurchase(game.access) ? bestPurchase(game.access) : null;
  const storeAffiliates = baseGameBuy ? await getStoreAffiliateMap() : undefined;

  const siblings = allEditions.filter((e) => e.id !== edition.id);
  // A standalone remake can verify a different game as proof of ownership.
  // Its parent’s trailer and screenshots can show an entirely different game.
  const ownMediaOnly = !!requiredSlug || hasIndependentInstaller(edition);
  const screenshots = edition.branding.screenshots?.length
    ? edition.branding.screenshots
    : ownMediaOnly ? [] : (game.screenshots ?? []);
  /*
   * Same fallback shape as screenshots above: the edition's own media when it
   * has any, the parent game's otherwise. An edition that adds a trailer should
   * show that trailer instead of the game's, not both.
   */
  const videos = edition.branding.videos?.length
    ? edition.branding.videos.filter(Boolean)
    : ownMediaOnly ? [] : (game.videos ?? []).filter(Boolean);
  const heroImage = edition.branding.heroImage;
  const heroMedia = heroMediaItems(videos, screenshots);

  const communityLinks = [
    { href: edition.links.discord, label: "Discord", icon: MessagesSquare },
    { href: edition.links.website, label: "Website", icon: Globe },
    { href: edition.links.wiki, label: "Wiki", icon: BookOpen },
    { href: edition.links.github, label: "GitHub", icon: ScrollText },
    { href: edition.links.forum, label: "Forum", icon: MessagesSquare },
  ].filter((l): l is { href: string; label: string; icon: typeof Globe } => Boolean(l.href));

  // As on game pages: media and summary on Overview, content first everywhere else.
  const showcase = tab === "overview";
  const actions = (
    <>
      {requiredSlug && <p className="w-full text-sm">The installer needs a copy of <Link className="font-semibold underline" href={`/games/${requiredSlug}`}>{requiredTitle}</Link>.</p>}
      {game.multiPassExclusive && (multiPassPublic ? <Link href="/multi-pass" className="inline-flex items-center gap-2 font-bold"><MultiPassMark/> Included with Multi Pass</Link> : <span className="font-bold">PlayBound Exclusive</span>)}
      {game.multiPassExclusive && !await mayPlay(session?.user?.id??null,game.slug) ? null : missingBase ? (<>{showcase && prerequisite}{baseGameBuy && <GetGameCta game={game} offer={baseGameBuy} size="lg" affiliates={storeAffiliates} asBaseGame />}</>) : isInstalled ? (
        <><PlayCta game={game} installed editionSlug={edition.slug} size="lg" /><Link className="game-tool" href={`/games/${game.slug}/manage?edition=${encodeURIComponent(edition.slug)}`}>Manage</Link></>
      ) : (
        <>
          <EditionInstallButton action={action} telemetryProps={telemetryProps} size="lg" />
          {/* One Add to Library: saves it to the account and asks the
              launcher to find it on this PC (signed out: launcher only). */}
          <EditionLibraryButton
            slug={game.slug}
            editionSlug={edition.slug}
            editionName={edition.name}
            initiallySaved={isSavedEdition}
            signedIn={Boolean(session?.user)}
            size="lg"
          />
          {secondary.map((alt) => (
            <EditionInstallButton
              key={alt.method}
              action={alt}
              telemetryProps={telemetryProps}
              size="lg"
              variant="secondary"
            />
          ))}
        </>
      )}
      {editionSupportsPartyPlay(edition) && <PartyAccess game={game} tier={tierFor(await gameAccessTiers(),game.slug)}
        standalone={!!edition.isStandalone && !isBaseRelease(edition) && !needsBase && !["steam","gog","epic"].includes(edition.installMethod)}>
        <Link className="game-tool" href={`/friends?game=${encodeURIComponent(game.slug)}&edition=${encodeURIComponent(edition.slug)}`}>Start Party</Link>
      </PartyAccess>}
      {session?.user?.id && <SendToPC install={edition.installMethod!=="browser"} target={{gameSlug:game.slug,editionSlug:edition.slug}} title={game.title+" · "+edition.name}/>}
    </>
  );

  const media = heroMedia.length > 0 ? (
    <GameHeroMedia
      key={`${edition.id}-${tab}`}
      items={heroMedia}
      title={edition.name}
      cover={heroImage || game.coverImage}
    />
  ) : (
    <div className="game-showcase-art">
      {heroImage ? (
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${heroImage})` }}
          aria-hidden
        />
      ) : (
        <GameArt game={game} showTitle={false} className="absolute inset-0" />
      )}
    </div>
  );
  const summary = (
    <div className="game-summary">
      <p className="game-kicker">
        <Link href={"/games/"+game.slug}>{game.title} edition</Link>
      </p>
      {edition.shortDescription && <p className="game-lead">{edition.shortDescription}</p>}
      {edition.serverName && <p className="text-sm font-semibold">Server: {edition.serverName}</p>}
      <div className="game-tags">
        <EditionTypeBadge edition={edition} />
        <VerificationBadge level={edition.verificationLevel} verified={edition.verified} />
        <EditionStatusBadge edition={edition} />
        {game.genres.filter(Boolean).map(genre => <Badge key={genre} tone="outline">{genre}</Badge>)}
      </div>
      <div className="game-meta">
        <RatingBadges ratings={ratings} href={`${pageBase}?tab=reviews`} />
      </div>
      {/* On Overview the full list sits right under this card. */}
      {tab !== "overview" && <GameEnhancementChips game={game} edition={edition} href={`${pageBase}#playbound-enhancements`} />}
      {isInstalled && !missingBase && <div className="desk-installed phone-hide"><strong>Installed</strong>
        <span id="desk-playtime" data-edition={edition.slug} /></div>}
      <div className="game-actions">
        {actions}
      </div>
    </div>
  );

  return (
    <div className="new-game-page game-studio play-desk">
      <TelemetryOnce event="edition_view" properties={telemetryProps} />
      <JsonLd
        data={graph(
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Games", path: "/discover" },
            { name: game.title, path: `/games/${game.slug}` },
            { name: edition.name, path: pageBase },
          ]),
          faqSchema(edition.faq ?? []),
          tab === "overview" ? verifiedVideos(edition.branding.videos?.length ? edition.name : game.title, videos) : null,
          {
            // VideoGame, not SoftwareApplication: Google validates the latter as a
            // rich result and requires a rating or review an edition does not have.
            "@type": "VideoGame",
            "@id": `${absoluteUrl(pageBase)}#software`,
            name: edition.name,
            isBasedOn: { "@id": gameId(requiredSlug ?? game.slug), name: requiredTitle, "@type": "VideoGame" },
            url: absoluteUrl(pageBase),
            applicationCategory: "GameApplication",
            ...(edition.developerName
              ? {
                  author: {
                    "@type": "Organization",
                    name: edition.developerName,
                    ...(edition.developerSlug
                      ? { url: absoluteUrl(`/developers/${edition.developerSlug}`) }
                      : {}),
                  },
                }
              : {}),
            ...(edition.license ? { license: edition.license } : {}),
            ...(edition.releaseYear ? { datePublished: String(edition.releaseYear) } : {}),
            ...(edition.version ? { softwareVersion: edition.version } : {}),
          }
        )}
      />

      {/* ── Heading and tabs ───────────────────────────────────── */}
      <GameHeading
        artwork={screenshots.find(Boolean) || heroImage || game.coverImage}
        meta={<><span>Edition</span>{edition.developerName && <span>{edition.developerName}</span>}<Link href={"/games/"+game.slug}>{game.title}</Link></>}
        title={edition.name}
        crumbs={[{ label: "Games", href: "/discover" }, { label: game.title, href: `/games/${game.slug}` }]}
      >
        {!showcase && actions}
        <ShareButtons
          url={`${SITE_URL}/games/${game.slug}/editions/${edition.slug}`}
          title={`${edition.name} · ${game.title}`}
          text={edition.shortDescription || game.tagline}
          kind="edition"
          slug={`${game.slug}/${edition.slug}`}
        />
      </GameHeading>
      {/* ── Sticky tab nav ───────────────────────────────────────── */}
      <CatalogNav surface="Edition" active={tab}
        items={[...EDITION_NAV_ORDER.filter(t=> t!=="servers" || editionSupportsPartyPlay(edition)).map(t => {
          const count = t === "discussion" ? discussionCount : t === "reviews" ? reviewCount : null;
          return {
            key: t,
            label: t === "servers" ? "Play Online" : t,
            href: t === "servers" ? pageBase+"#lobby"
              : t === "overview" ? pageBase : `${pageBase}?tab=${t}`,
            count: count ? <span className="ml-auto text-xs text-muted-foreground">{count}</span> : null,
          };
        }), ...(edition.soundtrack || (!ownMediaOnly && game.soundtrack) ? [{key: "soundtrack", href: pageBase + "#soundtrack"}] : [])]} />

      <div className="game-content">
        {tab === "overview" && (
          <OverviewTab
            requiredTitle={requiredTitle}
            userId={session?.user?.id}
            game={game}
            edition={edition}
            liveStats={liveStats}
            communityLinks={communityLinks}
            siblings={siblings}
            media={media}
            summary={summary}
            includeTesting={includeTesting}
          />
        )}

        {tab === "install" && (
          <InstallTab
            prerequisite={prerequisite}
            edition={edition}
            action={action}
            telemetryProps={telemetryProps}
          />
        )}

        {tab === "mods" && (
          <ModsTab
            userId={session?.user?.id}
            game={game}
            edition={edition}
            includeTesting={includeTesting}
          />
        )}

        {tab === "guides" && (
          <GuidesTab
            gameSlug={game.slug}
            editionSlug={edition.slug}
            editionName={edition.name}
            isSignedIn={Boolean(session?.user)}
            items={await safeQuery(
              () =>
                GuidePost.find({ gameSlug: game.slug, ...ugcScope })
                  .sort({ createdAt: -1 })
                  .limit(30)
                  .lean(),
              []
            )}
          />
        )}

        {tab === "achievements" && <GameActivity slug={game.slug} achievements title={game.title} steamAppId={edition.installConfig?.steam?.appId || edition.installConfig?.playbound_installer?.steamAppId} />}

        {tab === "news" && <NewsTab edition={edition} />}

        {tab === "discussion" && (
          <DiscussionTabSection
            game={game}
            edition={edition}
            isSignedIn={Boolean(session?.user)}
            query={{
              category: sp.category,
              sort: sp.sort,
              filter: sp.filter,
              q: sp.q,
            }}
          />
        )}

        {tab === "reviews" && (
          <section>
            <p className="mb-3 text-sm text-muted-foreground">
              These cover this edition specifically.{" "}
              <Link
                href={`/games/${game.slug}?tab=reviews`}
                className="text-primary hover:underline"
              >
                All {game.title} reviews
              </Link>
              .
            </p>
            <div className="space-y-8">
              <RatingsSummary ratings={ratings} subject={`the ${edition.name} edition`} />
              <EditorialReviewList ratings={ratings} />
              <div>
                <h3 className="mb-3 text-sm font-bold">Community reviews</h3>
            <ReviewList
              gameSlug={game.slug}
              isSignedIn={Boolean(session?.user)}
              items={await safeQuery(
                () =>
                  Review.find({ gameSlug: game.slug, ...ugcScope })
                    .sort({ createdAt: -1 })
                    .limit(30)
                    .lean(),
                [] as ReviewItem[]
              )}
              editionSlug={edition.slug}
              editionName={edition.name}
              hideSummary
            />
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/* ────────────────────────── Tabs ────────────────────────── */

function OverviewTab({
  requiredTitle,
  userId,
  game,
  edition,
  liveStats,
  communityLinks,
  siblings,
  media,
  summary, includeTesting,
}: {
  requiredTitle: string;
  includeTesting:boolean;
  userId?: string;
  game: Game;
  edition: Edition;
  liveStats: EntityLiveStats | null;
  communityLinks: { href: string; label: string; icon: typeof Globe }[];
  siblings: Edition[];
  media: React.ReactNode;
  summary: React.ReactNode;
}) {
  const requiredSlug = externalPrerequisite(edition);
  const size = downloadSize(edition.installConfig?.playbound_installer?.sizeMB ?? edition.installConfig?.official_download?.sizeMB ?? (requiredSlug ? null : game.sizeMB));
  const sizeText = size
    ? `~${size}`
    : "—";
  const capacity = editionServerCapacity(game.slug, edition.slug);
  const panels = factsEnabled(game.slug) && editionOptions(game, edition, siblings).ready;
  // The base game is still compared against, but it is not another edition.
  const otherEditions = siblings.filter(isAlternateEdition);

  const score = edition.soundtrack ?? (externalPrerequisite(edition) || hasIndependentInstaller(edition) ? null : game.soundtrack);
  return (
    <div className="new-game-overview grid">
      <div className="game-main">
        {media}
        <div className="game-story min-w-0">
          <OverviewDescription
            title={edition.name}
            text={edition.longDescription || edition.description}
            summaries={[edition.shortDescription]}
          >
            <div className="pb-story-links">
              <a href="#system-requirements">Performance on your PC</a>
              {score && <a href="#soundtrack">Soundtrack</a>}
            </div>
          </OverviewDescription>

          {edition.features.length > 0 && (
            <section className="game-panel">
              <h2>What makes it different</h2>
              <ul className="game-differences">
                {edition.features.map((feature) => (
                  <li key={feature}><GameFeatureIcon feature={feature} /> <span>{feature}</span></li>
                ))}
              </ul>
            </section>
          )}

          {panels && <EditionDecision game={game} edition={edition} siblings={siblings} />}
          {((edition.bestFor?.length ?? 0) > 0 || (edition.notFor?.length ?? 0) > 0) && (
            <section className="game-panel game-fit">
              <h2>Who it&apos;s for</h2>
              {edition.bestFor?.length ? (
                <>
                  <p className="game-kicker">Great if you want</p>
                  <ul>{edition.bestFor.map((item) => <li key={item}>{item}</li>)}</ul>
                </>
              ) : null}
              {edition.notFor?.length ? (
                <>
                  <p className="game-kicker">Look elsewhere if</p>
                  <ul>{edition.notFor.map((item) => <li key={item}>{item}</li>)}</ul>
                </>
              ) : null}
            </section>
          )}

          {factsEnabled(game.slug) && <EditionControls game={game} edition={edition} />}
          <ReviewedAnswers game={game} edition={edition} />
          {edition.faq.length > 0 && (
            <section>
              <SectionHeader title="Frequently Asked Questions" />
              <div className="mt-3 space-y-2.5">
                {edition.faq.map((item, i) => (
                  <details key={i} className="group rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-bold text-foreground">
                      {item.q}
                      <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
                  </details>
                ))}
              </div>
            </section>
          )}

          {otherEditions.length > 0 && (
            <section>
              <SectionHeader
                title="Other editions"
                href={`/games/${game.slug}?tab=editions`}
                linkLabel="View all editions"
              />
              <ul className="edition-list">
                {otherEditions.slice(0, 4).map((sibling) => (
                  <li key={sibling.id}><EditionCard game={game} edition={sibling} /></li>
                ))}
              </ul>
            </section>
          )}
          <ModsTab game={game} userId={userId} edition={edition} includeTesting={includeTesting} compact />
        </div>
      </div>
      <div className="game-side">
        {summary}
        <GameCircle key={game.slug+":"+edition.slug} slug={game.slug} edition={edition.slug} name={edition.name} online={editionSupportsPartyPlay(edition)} party={editionSupportsPartyPlay(edition)} directory={process.env.PLAYBOUND_ROOMS_READ==="1"&&process.env.PLAYBOUND_ROOMS_WEB==="1"} />
        <CompletionTimes gameSlug={game.slug} editionSlug={edition.slug} />

        <aside className="game-aside min-w-0">
          <SystemRequirements game={game} edition={edition} showDetails={panels} />
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-sm font-extrabold tracking-wider text-muted-foreground uppercase">
              Edition details
            </h2>
            <dl className="mt-3.5 space-y-3 text-sm [&>div:last-child]:border-b-0 [&>div:last-child]:pb-0">
              <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                <dt className="text-muted-foreground">Base Game</dt>
                <dd className="font-semibold text-right">
                  <Link href={`/games/${requiredSlug ?? game.slug}`} className="text-primary hover:underline">
                    {requiredTitle}
                  </Link>
                </dd>
              </div>
              {capacity && (
                <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                  <dt className="text-muted-foreground">Max players per server</dt>
                  <dd className="font-semibold text-right">{capacity.label}</dd>
                </div>
              )}
              {!panels && <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                <dt className="text-muted-foreground">Install Method</dt>
                <dd className="font-semibold text-right">{INSTALL_METHOD_LABELS[edition.installMethod]}</dd>
              </div>}
              <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                <dt className="text-muted-foreground">Approx. Size</dt>
                <dd className="font-semibold text-right">{sizeText}</dd>
              </div>
              {edition.developerName && (
                <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                  <dt className="text-muted-foreground">Developer</dt>
                  <dd className="font-semibold text-right">
                    {edition.developerSlug ? (
                      <Link href={`/developers/${edition.developerSlug}`} className="text-primary hover:underline">
                        {edition.developerName}
                      </Link>
                    ) : (
                      edition.developerName
                    )}
                  </dd>
                </div>
              )}
              {(edition.license || game.license) && (
                <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                  <dt className="text-muted-foreground">License</dt>
                  <dd className="font-semibold text-right text-xs max-w-[160px]">{edition.license || game.license}</dd>
                </div>
              )}
              {edition.releaseYear && (
                <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                  <dt className="text-muted-foreground">First Released</dt>
                  <dd className="font-semibold text-right">{edition.releaseYear}</dd>
                </div>
              )}
              {!panels && edition.version && (
                <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                  <dt className="shrink-0 text-muted-foreground">Version</dt>
                  <dd className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{edition.version}</dd>
                </div>
              )}
            </dl>
          </div>
          <GameEnhancementsSection game={game} edition={edition} editions={[edition,...siblings]} />
        <GameSaves game={game} edition={edition} />
        <GameSoundtrack title={edition.soundtrack ? edition.name : game.title} soundtrack={score} source={edition.soundtrack ? undefined : "Base game"} />
          {!panels && edition.languages.length > 0 && (
            <section>
              <SectionHeader title="Supported Languages" />
              <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground">
                <Languages className="size-4 text-primary" />
                {edition.languages.join(", ")}
              </p>
            </section>
          )}

          {communityLinks.length > 0 && (
            <section>
              <SectionHeader title="Project links" />
              <div className="mt-3 flex flex-wrap gap-2.5">
                {communityLinks.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={`${label}-${href}`}
                    href={withOutboundUtm(href, {
                      campaign: "edition_page",
                      content: edition.slug,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-secondary px-4 text-sm font-bold transition-colors hover:border-primary/50 hover:bg-secondary/80"
                  >
                    <Icon className="size-4 text-primary" />
                    {label}
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section>
            <SectionHeader title="PlayBound Certification" />
            <div className="mt-3 rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center gap-3">
                {!verificationPending(edition) && edition.verifiedAt && (
                  <span className="text-xs text-muted-foreground">
                    Last checked {edition.verifiedAt.slice(0, 10)}
                  </span>
                )}
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                {verificationPending(edition) ? "This edition has not been verified." : VERIFICATION_DESCRIPTIONS[edition.verificationLevel]}
              </p>
              {edition.verificationNote && (
                <p className="mt-2 rounded-lg bg-secondary/50 p-3 text-sm leading-relaxed font-medium">{edition.verificationNote}</p>
              )}
            </div>
          </section>

          {liveStats && <ActivityStatsCard
            playingNow={liveStats.playingNow || undefined}
            rows={[
              { label: "Players this month", value: liveStats.playersThisMonth },
              { label: "Live servers", value: liveStats.serverCount },
            ]}
          />}
          <GameActivity slug={game.slug} />

          {(edition.credits?.length ?? 0) > 0 && (
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="text-sm font-extrabold tracking-wider text-muted-foreground uppercase">Credits</h2>
              <ul className="mt-3.5 space-y-2 text-sm">
                {edition.credits!.map((credit, i) => (
                  <li key={i}>
                    {credit.url ? (
                      <a href={credit.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                        {credit.name}
                      </a>
                    ) : (
                      <span className="font-semibold">{credit.name}</span>
                    )}
                    {credit.role && <span className="block text-xs text-muted-foreground">{credit.role}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {liveStats && liveStats.serverCount > 0 && (
            <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
              <Link
                href={serversHref(game.slug, edition.slug)}
                className="inline-flex items-center gap-2 font-bold text-primary hover:underline"
              >
                <Server className="size-4" />
                Browse {edition.name} Servers
              </Link>
            </div>
          )}

        </aside>
      </div>
      <div className="game-depth min-w-0"><div id="game-picks" /></div>
    </div>
  );
}

function InstallTab({
  prerequisite,
  edition,
  action,
  telemetryProps,
}: {
  edition: Edition;
  prerequisite: React.ReactNode;
  action: ReturnType<typeof resolveInstallAction>;
  telemetryProps: ReturnType<typeof editionTelemetryProps>;
}) {
  return (
    <section id="install" className="space-y-6">
      <SectionHeader title="Installation & Setup" />
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
          {action.kind === "launcher" ? "Install with PlayBound" : INSTALL_METHOD_LABELS[edition.installMethod]}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {prerequisite ?? <EditionInstallButton action={action} telemetryProps={telemetryProps} size="lg" />}
        </div>

        {action.kind==="launcher"&&<p className="mt-4">Choose Install to open this edition in the launcher. Approve any required components, wait for the install to finish, then select Play on this edition.</p>}
        {action.kind!=="instructions" && edition.installConfig.manual?.steps?.length ? <details className="pb-notes"><summary>Manual installation</summary><EditionInstallSteps steps={edition.installConfig.manual.steps}/></details>:null}
        {resolveSecondaryActions(edition).filter(item=>item.method==="official_download").map(item=><div key={item.method} className="mt-3"><EditionInstallButton action={item} telemetryProps={telemetryProps} variant="secondary"/></div>)}
        {action.steps?.length ? (
          <div className="mt-6">
            <p className="mb-3 text-xs font-bold tracking-wide text-muted-foreground uppercase">
              Step-by-Step Instructions
            </p>
            <EditionInstallSteps steps={action.steps} />
          </div>
        ) : null}

        {action.note && <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{action.note}</p>}
        {edition.requirements?.notes && (
          <p className="mt-4 rounded-xl border border-amber-500/40 bg-amber-400/10 p-4 text-sm font-medium">
            {edition.requirements.notes}
          </p>
        )}
      </div>
    </section>
  );
}

async function ModsTab({
  compact,
  userId,
  game,
  edition,
  includeTesting,
}: {
  game: Game;
  edition: Edition;
  includeTesting: boolean;
  userId?: string;
  compact?: boolean;
}) {
  const mods = await modsForEdition(game.slug, edition.slug, { includeTesting });

  if (mods.length === 0) {
    if (compact) return null;
    return (
      <div>
        <EmptyHint icon={Wrench}>No edition-specific mods yet</EmptyHint>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold">Mods for {edition.name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Mods tagged specifically for this edition.
        </p>
      </div>
      <CatalogModsShelf game={game} mods={mods} userId={userId} />
    </div>
  );
}

function NewsTab({ edition }: { edition: Edition }) {
  const notes = edition.patchNotes ?? [];
  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold">News & patch notes</h2>
      {notes.length > 0 ? (
        <div className="space-y-3">
          {notes.map((note, i) => (
            <div
              key={`${note.version}-${i}`}
              className="rounded-xl border border-border bg-card p-5"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge tone="brand">
                  <Newspaper className="size-3" /> Patch
                </Badge>
                {note.date && <span>{note.date}</span>}
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">v{note.version}</span>
              </div>
              <h3 className="mt-2 font-bold">{note.title || `Version ${note.version}`}</h3>
              {note.body && (
                <p className="mt-1 line-clamp-4 whitespace-pre-line text-sm text-muted-foreground">
                  {note.body}
                </p>
              )}
              {note.url && (
                <Link
                  href={withOutboundUtm(note.url, {
                    campaign: "edition_page",
                    content: edition.slug,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"
                >
                  Full notes
                </Link>
              )}
            </div>
          ))}
        </div>
      ) : (
        <EmptyHint icon={Newspaper}>No patch notes for {edition.name} yet.</EmptyHint>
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
}

async function DiscussionTabSection({
  game,
  edition,
  isSignedIn,
  query,
}: {
  game: Game;
  edition: Edition;
  isSignedIn: boolean;
  query: BoardQuery;
}) {
  const categories = visibleCategories(game);
  const { topics, pinned } = await boardTopics({
    gameSlug: game.slug,
    ...editionScopedUgcFilter(edition.slug),
  }, query);

  return (
    <DiscussionBoard
      gameSlug={game.slug}
      editionSlug={edition.slug}
      gameTitle={edition.name}
      isSignedIn={isSignedIn}
      categories={categories}
      topics={topics}
      pinned={pinned}
      communityLinks={game.communityLinks}
      query={query}
    />
  );
}

function GuidesTab({
  gameSlug,
  editionSlug,
  editionName,
  isSignedIn,
  items,
}: {
  gameSlug: string;
  editionSlug: string;
  editionName: string;
  isSignedIn: boolean;
  items: PostDoc[];
}) {
  return (
    <div className="space-y-6">
      <TelemetryOnce event="guide_viewed" properties={{ gameSlug }} />
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Guides for {editionName}</h2>
        <ContentForm
          kind="guide"
          gameSlug={gameSlug}
          editionSlug={editionSlug}
          editionName={editionName}
          isSignedIn={isSignedIn}
        />
      </div>
      {items.length > 0 ? (
        <div className="space-y-3">
          {items.map((g) => (
            <div key={String(g._id)} className="rounded-xl border border-border bg-card p-4">
              <p className="font-semibold">{g.title}</p>
              <p className="mt-1.5 line-clamp-4 whitespace-pre-line text-sm text-muted-foreground">
                {g.body}
              </p>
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
