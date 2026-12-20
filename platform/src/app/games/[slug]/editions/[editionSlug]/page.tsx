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
import { notFound, permanentRedirect, unstable_rethrow } from "next/navigation";
import {
  BookOpen,
  ChevronDown,
  Download,
  Film,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Languages,
  MessagesSquare,
  Monitor,
  Newspaper,
  Play,
  ScrollText,
  Server,
  Sparkles,
  Wrench,
} from "lucide-react";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import Review from "@/lib/models/Review";
import GuidePost from "@/lib/models/GuidePost";
import DiscussionTopic from "@/lib/models/DiscussionTopic";
import LibraryEntry from "@/lib/models/LibraryEntry";
import LibraryModEntry from "@/lib/models/LibraryModEntry";
import { PlayCta } from "@/components/GameCard";
import { ReviewList, type ReviewItem } from "@/components/reviews/ReviewList";
import { EditorialReviewList, RatingBadges, RatingsSummary } from "@/components/reviews/Ratings";
import { getRatings } from "@/lib/ratingsData";
import { ContentForm } from "@/components/ContentForm";
import { DiscussionBoard } from "@/components/discussion/DiscussionBoard";
import { ScrollActiveTab } from "@/components/discussion/ScrollActiveTab";
import { visibleCategories } from "@/lib/discussion/categories";
import { editionScopedUgcFilter } from "@/lib/ugcTarget";
import { canonicalSlugFor, getGame } from "@/lib/catalog";
import { getEditionBySlug, listEditionsForGame, editionTelemetryProps } from "@/lib/editions";
import { resolveInstallAction, resolveSecondaryActions } from "@/lib/editionInstall";
import { INSTALL_METHOD_LABELS, VERIFICATION_DESCRIPTIONS } from "@/lib/editionTypes";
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
import { editionInstalledFrom, baseInstalledFrom, baseReleaseSlugs, editionNeedsBase } from "@/lib/editionInstalled";
import {
  EditionInstallButton,
  EditionInstallSteps,
} from "@/components/editions/EditionInstallButton";
import {
  EditionPopulationBadge,
  EditionStatusBadge,
  EditionTypeBadge,
  VerificationBadge,
} from "@/components/editions/EditionBadges";
import { EditionCard } from "@/components/editions/EditionCard";
import { getEditionLiveStats, type EntityLiveStats } from "@/lib/liveActivity";
import { PlayingNowBadge } from "@/components/ActivityStats";
import { ActivityStatsCard } from "@/components/ActivityStatsCard";
import { ModCard } from "@/components/ModCard";
import { LauncherInstallButton } from "@/components/LauncherInstallButton";
import { launcherPlayModUrl } from "@/lib/launcher";
import { modsForEdition } from "@/lib/mods";
import { cn } from "@/lib/utils";
import { classifyMediaUrl } from "@/lib/mediaEmbed";
import { TrailerFrame } from "@/components/TrailerFrame";
import { HlsVideo } from "@/components/HlsVideo";
import { GameHardwareCompatibility } from "@/components/hardware/GameHardwareCompatibility";

type Params = Promise<{ slug: string; editionSlug: string }>;

/**
 * Same fixed order as the game page subnav (Overview, Editions, Mods, Media,
 * Controls, Install, Reviews, Achievements, then the rest), minus the tabs an
 * edition page does not have. Servers is a link, not a tab.
 */
const EDITION_NAV_ORDER = [
  "overview",
  "mods",
  "media",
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

/** A failed UGC read must not take the whole edition page down with it. */
async function safeQuery<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    await dbConnect();
    return await fn();
  } catch (err) {
    console.error("Edition page query failed:", err);
    return fallback;
  }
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

export default async function EditionPage({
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
  const screenshots = edition.branding.screenshots?.length
    ? edition.branding.screenshots
    : (game.screenshots ?? []);
  /*
   * Same fallback shape as screenshots above: the edition's own media when it
   * has any, the parent game's otherwise. An edition that adds a trailer should
   * show that trailer instead of the game's, not both.
   */
  const videos = edition.branding.videos?.length
    ? edition.branding.videos.filter(Boolean)
    : (game.videos ?? []).filter(Boolean);
  const requirements = edition.requirements ?? game.systemRequirements;
  const heroImage = edition.branding.heroImage;

  const communityLinks = [
    { href: edition.links.discord, label: "Discord", icon: MessagesSquare },
    { href: edition.links.website, label: "Website", icon: Globe },
    { href: edition.links.wiki, label: "Wiki", icon: BookOpen },
    { href: edition.links.github, label: "GitHub", icon: ScrollText },
    { href: edition.links.forum, label: "Forum", icon: MessagesSquare },
  ].filter((l): l is { href: string; label: string; icon: typeof Globe } => Boolean(l.href));

  return (
    <div>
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
          tab === "media" ? verifiedVideos(edition.branding.videos?.length ? edition.name : game.title, videos) : null,
          {
            // VideoGame, not SoftwareApplication: Google validates the latter as a
            // rich result and requires a rating or review an edition does not have.
            "@type": "VideoGame",
            "@id": `${absoluteUrl(pageBase)}#software`,
            name: edition.name,
            isBasedOn: { "@id": gameId(game.slug), name: game.title, "@type": "VideoGame" },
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

      {/* ── Hero ─────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-border">
        {heroImage ? (
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${heroImage})` }}
            aria-hidden
          />
        ) : (
          <GameArt game={game} showTitle={false} className="absolute inset-0" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/70 to-black/30" />
        <div className="relative space-y-4 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <Link
            href={`/games/${game.slug}`}
            className="inline-flex items-center gap-1 text-sm font-semibold text-white/70 hover:text-white hover:underline"
          >
            ← {game.title}
          </Link>
          <h1 className="max-w-4xl text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
            {edition.name}
          </h1>
          {edition.serverName && (
            <p className="text-sm font-semibold text-white/70">Server: {edition.serverName}</p>
          )}
          {edition.shortDescription && (
            <p className="max-w-3xl text-base leading-relaxed text-white/90 sm:text-lg">{edition.shortDescription}</p>
          )}
          <p className="text-xs font-medium text-white/70">
            {[game.genres.filter(Boolean).join(" / "), edition.releaseYear ?? game.releaseYear]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <EditionTypeBadge edition={edition} />
            <VerificationBadge level={edition.verificationLevel} />
            <EditionStatusBadge edition={edition} />
            {liveStats && liveStats.playingNow > 0 ? (
              <EditionPopulationBadge edition={edition} population={liveStats.playingNow} />
            ) : liveStats ? (
              <PlayingNowBadge
                count={liveStats.playingNow}
                className="border-white/20 bg-black/40 text-white"
              />
            ) : null}
          </div>
          <RatingBadges ratings={ratings} href={`${pageBase}?tab=reviews`} />
          <GameEnhancementChips game={game} edition={edition} href={`${pageBase}#playbound-enhancements`} />
          <div className="flex flex-wrap items-center gap-3 pt-2">
            {missingBase ? (<>{prerequisite}{baseGameBuy && <GetGameCta game={game} offer={baseGameBuy} size="lg" affiliates={storeAffiliates} asBaseGame />}</>) : isInstalled ? (
              <PlayCta game={game} installed editionSlug={edition.slug} size="lg" />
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
            <ShareButtons
              url={`${SITE_URL}/games/${game.slug}/editions/${edition.slug}`}
              title={`${edition.name} · ${game.title}`}
              text={edition.shortDescription || game.tagline}
              kind="edition"
              slug={`${game.slug}/${edition.slug}`}
              tone="onImage"
            />
          </div>
        </div>
      </section>

      {/* ── Sticky tab nav ───────────────────────────────────────── */}
      <nav className="no-scrollbar sticky top-0 z-20 flex gap-1 overflow-x-auto border-b border-border bg-background/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
        <ScrollActiveTab activeKey={tab} />
        {EDITION_NAV_ORDER.map((t) => {
          if (t === "servers") {
            return (
              <Link
                key={t}
                href={serversHref(game.slug, edition.slug)}
                data-tab="servers"
                className="border-b-2 border-transparent px-3 py-3 text-sm font-semibold whitespace-nowrap capitalize text-muted-foreground transition-colors hover:text-foreground"
              >
                servers
              </Link>
            );
          }
          const count =
            t === "discussion" ? discussionCount : t === "reviews" ? reviewCount : null;
          return (
            <Link
              key={t}
              href={t === "overview" ? pageBase : `${pageBase}?tab=${t}`}
              data-tab={t}
              className={cn(
                "border-b-2 px-3 py-3 text-sm font-semibold whitespace-nowrap capitalize transition-colors",
                tab === t
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {t}
              {count != null && count > 0 ? (
                <span className="ml-1 text-xs font-normal text-muted-foreground">{count}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="px-4 py-8 sm:px-6 lg:px-8">
        {tab === "overview" && (
          <OverviewTab
            game={game}
            edition={edition}
            liveStats={liveStats}
            screenshots={screenshots}
            requirements={requirements}
            communityLinks={communityLinks}
            siblings={siblings}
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

        {tab === "media" && (
          <MediaTab edition={edition} game={game} screenshots={screenshots} videos={videos} />
        )}
      </div>
    </div>
  );
}

/* ────────────────────────── Tabs ────────────────────────── */

function OverviewTab({
  game,
  edition,
  liveStats,
  screenshots,
  requirements,
  communityLinks,
  siblings,
}: {
  game: Game;
  edition: Edition;
  liveStats: EntityLiveStats | null;
  screenshots: string[];
  requirements: Edition["requirements"] | Game["systemRequirements"];
  communityLinks: { href: string; label: string; icon: typeof Globe }[];
  siblings: Edition[];
}) {
  const size = downloadSize(edition.installConfig?.playbound_installer?.sizeMB ?? edition.installConfig?.official_download?.sizeMB ?? game.sizeMB);
  const sizeText = size
    ? `~${size}`
    : "—";

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-10">
        <ReviewedAnswers game={game} edition={edition} />
        {factsEnabled(game.slug) && <EditionDecision game={game} edition={edition} siblings={siblings} />}
        {factsEnabled(game.slug) && <EditionControls game={game} edition={edition} />}
        <GameEnhancementsSection game={game} edition={edition} />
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
                  Why {edition.name} sticks with us
                </h2>
                <p className="mt-2 text-base leading-relaxed text-foreground/85 sm:text-lg">
                  {game.thatOneThing}
                </p>
              </div>
            </div>
          </section>
        )}

        {edition.features.length > 0 && (
          <section>
            <SectionHeader title="What makes it different" />
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {edition.features.map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-2.5 rounded-xl border border-border bg-card p-3.5 text-sm leading-relaxed"
                >
                  <GameFeatureIcon feature={feature} className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span className="font-medium text-foreground/90">{feature}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(edition.longDescription || edition.description) && (
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-lg font-bold">About {edition.name}</h2>
            <div className="mt-3 space-y-4 leading-relaxed text-muted-foreground">
              {(edition.longDescription || edition.description).split("\n\n").map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </section>
        )}

        <GameSoundtrack title={edition.name} soundtrack={edition.soundtrack} />

        {edition.whyWePickedIt && (
          <section>
            <SectionHeader title="Why we picked it" />
            <p className="mt-3 leading-relaxed text-muted-foreground">{edition.whyWePickedIt}</p>
          </section>
        )}

        {((edition.bestFor?.length ?? 0) > 0 || (edition.notFor?.length ?? 0) > 0) && (
          <section>
            <h2 className="text-lg font-bold">Who it&apos;s for</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {edition.bestFor?.length ? (
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                    Great if you want
                  </p>
                  <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
                    {edition.bestFor.map((item) => (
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
              {edition.notFor?.length ? (
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Look elsewhere if
                  </p>
                  <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
                    {edition.notFor.map((item) => (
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
          <SectionHeader title="Will this run on your PC?" />
          <div className="mt-3">
            <GameHardwareCompatibility gameSlug={game.slug} editionSlug={edition.slug} />
          </div>
        </section>

        {requirements && (requirements.min || requirements.recommended) && (
          <section>
            <SectionHeader title="System requirements" />
            {!edition.requirements && <p className="mt-2 text-sm text-muted-foreground">These requirements come from {game.title}. This edition has no separate requirements listed.</p>}
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {requirements.min && (
                <div className="rounded-xl border border-border bg-card p-5">
                  <p className="flex items-center gap-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    <Monitor className="size-4 text-primary" /> Minimum Requirements
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-foreground/90">{requirements.min}</p>
                </div>
              )}
              {requirements.recommended && (
                <div className="rounded-xl border border-border bg-card p-5">
                  <p className="flex items-center gap-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    <Monitor className="size-4 text-primary" /> Recommended Requirements
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-foreground/90">{requirements.recommended}</p>
                </div>
              )}
            </div>
          </section>
        )}


        {edition.languages.length > 0 && (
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
            <SectionHeader title="Community & Links" />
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
              <VerificationBadge level={edition.verificationLevel} />
              {edition.verifiedAt && (
                <span className="text-xs text-muted-foreground">
                  Last checked {edition.verifiedAt.slice(0, 10)}
                </span>
              )}
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
              {VERIFICATION_DESCRIPTIONS[edition.verificationLevel]}
            </p>
            {edition.verificationNote && (
              <p className="mt-2 rounded-lg bg-secondary/50 p-3 text-sm leading-relaxed font-medium">{edition.verificationNote}</p>
            )}
          </div>
        </section>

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

        {siblings.length > 0 && (
          <section>
            <SectionHeader
              title="Other ways to play"
              href={`/games/${game.slug}#editions`}
              linkLabel="View all editions"
            />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {siblings.slice(0, 4).map((sibling) => (
                <EditionCard key={sibling.id} game={game} edition={sibling} />
              ))}
            </div>
          </section>
        )}

        <section className="rounded-xl border border-border bg-secondary/30 p-5 text-sm">
          <p className="flex items-center gap-2 font-bold text-foreground">
            <Download className="size-4 text-primary" /> Looking for the base game?
          </p>
          <p className="mt-1.5 leading-relaxed text-muted-foreground">
            <Link href={`/games/${game.slug}`} className="font-semibold text-primary hover:underline">
              {game.title}
            </Link>{" "}
            has an overview, reviews, guides, and discussions covering every edition.
          </p>
        </section>
      </div>

      <aside className="min-w-0 space-y-6">
        <CompletionTimes gameSlug={game.slug} editionSlug={edition.slug} />
        {liveStats && <ActivityStatsCard
          playingNow={liveStats.playingNow}
          rows={[
            { label: "Players this month", value: liveStats.playersThisMonth },
            { label: "Live servers", value: liveStats.serverCount },
          ]}
        />}
        <GameActivity slug={game.slug} />

        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="text-sm font-extrabold tracking-wider text-muted-foreground uppercase">
            Edition Facts
          </h2>
          <dl className="mt-3.5 space-y-3 text-sm [&>div:last-child]:border-b-0 [&>div:last-child]:pb-0">
            <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
              <dt className="text-muted-foreground">Base Game</dt>
              <dd className="font-semibold text-right">
                <Link href={`/games/${game.slug}`} className="text-primary hover:underline">
                  {game.title}
                </Link>
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
              <dt className="text-muted-foreground">Install Method</dt>
              <dd className="font-semibold text-right">{INSTALL_METHOD_LABELS[edition.installMethod]}</dd>
            </div>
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
            {edition.version && (
              <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                <dt className="shrink-0 text-muted-foreground">Version</dt>
                <dd className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{edition.version}</dd>
              </div>
            )}
          </dl>
        </div>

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
            <p className="mt-1.5 text-xs text-muted-foreground">
              {liveStats.serverCount} live server{liveStats.serverCount === 1 ? "" : "s"} with {liveStats.playingNow} active player{liveStats.playingNow === 1 ? "" : "s"}.
            </p>
          </div>
        )}

        {siblings.length > 0 && (
          <div className="rounded-2xl border border-border bg-card p-5">
            <h2 className="text-sm font-extrabold tracking-wider text-muted-foreground uppercase">
              Other Editions
            </h2>
            <div className="mt-3 space-y-2">
              {siblings.slice(0, 3).map((sib) => (
                <Link
                  key={sib.id}
                  href={editionPagePath(game.slug, sib)}
                  className="block rounded-xl border border-border/60 bg-secondary/30 p-2.5 transition-colors hover:border-primary/50 hover:bg-secondary/60"
                >
                  <p className="text-sm font-bold text-foreground truncate">{sib.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">{sib.type || "edition"}</p>
                </Link>
              ))}
            </div>
          </div>
        )}
      </aside>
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
          Install Method — {INSTALL_METHOD_LABELS[edition.installMethod]}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {prerequisite ?? <EditionInstallButton action={action} telemetryProps={telemetryProps} size="lg" />}
        </div>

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
  game,
  edition,
  includeTesting,
}: {
  game: Game;
  edition: Edition;
  includeTesting: boolean;
}) {
  const mods = await modsForEdition(game.slug, edition.slug, { includeTesting });

  let installedModSlugs = new Set<string>();
  try {
    const session = await getServerSession(authOptions);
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
    console.error("Edition mods tab library load failed:", err);
  }

  if (mods.length === 0) {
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
                  Full notes →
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
  query: { category?: string; sort?: string; filter?: string; q?: string };
}) {
  const categories = visibleCategories(game);
  const filter = query.filter ?? "all";
  const sort = query.sort ?? "activity";
  const category = query.category;
  const q = query.q?.trim() ?? "";

  const mongoQuery: Record<string, unknown> = {
    gameSlug: game.slug,
    ...editionScopedUgcFilter(edition.slug),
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
      editionSlug={edition.slug}
      gameTitle={edition.name}
      isSignedIn={isSignedIn}
      categories={categories}
      topics={topics.map(mapTopic)}
      pinned={filter === "pinned" ? [] : pinned.map(mapTopic)}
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

function MediaTab({
  edition,
  game,
  screenshots,
  videos,
}: {
  edition: Edition;
  game: Game;
  screenshots: string[];
  videos: string[];
}) {
  const vids = videos.map(classifyMediaUrl);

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
          {vids.length > 0 && screenshots.length > 0 && <span aria-hidden>·</span>}
          {screenshots.length > 0 && (
            <a href="#media-screenshots" className="font-medium text-primary hover:underline">
              {`${screenshots.length} ${screenshots.length === 1 ? "screenshot" : "screenshots"}`}
            </a>
          )}
        </nav>
      </div>

      {/*
        Videos were stored on the edition and never rendered — branding.videos
        round-trips through the admin editor and the model, but this tab only
        ever drew screenshots, so anything added here vanished. Same treatment
        the game page gives them, including the YouTube/Vimeo/HLS split.
      */}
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
                    title={`${edition.name} video`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full"
                  />
                ) : (
                  <HlsVideo
                    src={v.src}
                    title={`${edition.name} video`}
                    poster={edition.branding.heroImage || game.coverImage || undefined}
                    className="h-full w-full object-contain"
                  />
                )}
              </div>
            ))}
          </div>
        </details>
      )}

      {screenshots.length > 0 ? (
        <details id="media-screenshots" open className="group scroll-mt-24 rounded-xl border border-border bg-card/50 overflow-hidden">
          <summary className="flex cursor-pointer select-none items-center justify-between px-4 py-3 bg-secondary/30 transition-colors hover:bg-secondary/50 font-semibold text-sm">
            <span className="flex items-center gap-2">
              <ImageIcon className="size-4 text-primary" />
              <span>Screenshots</span>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground font-normal">
                {screenshots.length}
              </span>
            </span>
            <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="p-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {screenshots.map((src, i) => (
              <a
                key={src}
                href={src}
                target="_blank"
                rel="noreferrer"
                className="relative aspect-video overflow-hidden rounded-lg border border-border bg-secondary transition-transform hover:scale-[1.01]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={`${edition.name} screenshot ${i + 1} of ${screenshots.length}`}
                  className="h-full w-full object-cover"
                />
              </a>
            ))}
          </div>
        </details>
      ) : vids.length === 0 ? (
        /* Only when there is no media at all — cover art under a row of videos
           is filler, not a fallback. */
        <div className="space-y-3">
          <EmptyHint icon={Gamepad2}>
            No screenshots for {edition.name} yet.
            {game.coverImage ? " Showing cover art below." : ""}
          </EmptyHint>
          {game.coverImage ? (
            <div className="relative aspect-video overflow-hidden rounded-lg border border-border">
              <GameArt game={game} showTitle={false} className="absolute inset-0" />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
