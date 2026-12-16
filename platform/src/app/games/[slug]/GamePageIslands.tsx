import { physicalCopiesByPlatform } from "@/lib/commerce/physicalCopies";
import Link from "next/link";
import { toHomeCardGame } from "@/lib/discoverListing";
import { getServerSession } from "next-auth/next";
import { Play, Users } from "lucide-react";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import DiscussionTopic from "@/lib/models/DiscussionTopic";
import Review from "@/lib/models/Review";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { collectionsFeaturing, listGames } from "@/lib/catalog";
import { getDiscoveryContext } from "@/lib/access/discover";
import { filterGamesByMode } from "@/lib/access/discoveryMode";
import { getDiscordPresence } from "@/lib/discordPresence";
import {
  getGameLiveStats,
  getGameTopPlayers,
  getEditionLiveStats,
} from "@/lib/liveActivity";
import { resolvedGameUgcFilter } from "@/lib/gameUgcScope";
import { issueForGame } from "@/lib/weekly";
import { LocateGameButton } from "@/components/LocateGameButton";
import { PlayCta } from "@/components/GameCard";
import {
  GetGameStoreButtons,
  GameCommerce,
  type StoreAffiliateMap,
} from "@/components/GameCommerce";
import { bestPurchase } from "@/lib/access/offers";
import { directPurchaseRequired, isBaseGameRequirement } from "@/lib/access/resolver";
import { getStoreAffiliateMap } from "@/lib/commerce/affiliates";
import { Badge } from "@/components/ui/bits";
import { PlayingNowBadge } from "@/components/ActivityStats";
import { ActivityStatsCard } from "@/components/ActivityStatsCard";
import { CommunityCard } from "@/components/discussion/CommunityCard";
import { CompatibleMoreLikeThis } from "@/components/CompatibleGameCardGrid";
import { EditionsSection } from "@/components/editions/EditionsSection";
import { GameIncompatibilityBanner } from "@/components/GameIncompatibilityBanner";
import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { supportsOnlineMultiplayer } from "@/lib/multiplayer/support";

function GameHeroPartyButton({ game }: { game: Game }) {
  if (!supportsOnlineMultiplayer(game)) return null;
  return (
    <Link
      href={`/friends?game=${encodeURIComponent(game.slug)}`}
      className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-7 text-base font-bold text-primary-foreground transition hover:opacity-90"
    >
      <Users className="size-5" aria-hidden />
      Start Party
    </Link>
  );
}

async function safeQuery<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    await dbConnect();
    return await fn();
  } catch {
    return fallback;
  }
}

async function resolveInitiallyInLibrary(slug: string): Promise<{
  signedIn: boolean;
  initiallyInLibrary: boolean;
}> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { signedIn: false, initiallyInLibrary: false };
  try {
    await dbConnect();
    const row = await LibraryEntry.findOne({
      userId: session.user.id,
      gameSlug: slug,
    })
      .select("gameSlug")
      .lean();
    return { signedIn: true, initiallyInLibrary: Boolean(row) };
  } catch {
    return { signedIn: true, initiallyInLibrary: false };
  }
}

function Pulse({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-muted/50 ${className ?? ""}`} />;
}

/** Hero playing-now — master / telemetry work streams after first paint. */
export async function GameHeroPlayingNow({ slug }: { slug: string }) {
  const liveStats = await getGameLiveStats(slug).catch(() => null);
  if (!liveStats) return null;
  return (
    <PlayingNowBadge
      count={liveStats.playingNow}
      className="border-white/15 bg-black/40 text-white"
    />
  );
}

export function GameHeroPlayingNowFallback() {
  return <Pulse className="h-6 w-28 rounded-full" />;
}

/** Hero chip when this device already has an installed library row. */
export async function GameHeroInLibraryBadge({ slug }: { slug: string }) {
  const { signedIn, initiallyInLibrary } = await resolveInitiallyInLibrary(slug);
  if (!signedIn || !initiallyInLibrary) return null;
  return <Badge tone="play">In Library</Badge>;
}

/** Hero CTAs that need library membership — keep Play ready without waiting. */
export async function GameHeroActions({
  game,
  choosable,
}: {
  game: Game;
  choosable: boolean;
}) {
  const { initiallyInLibrary } = await resolveInitiallyInLibrary(game.slug);
  const buy = bestPurchase(game.access);
  const isBaseGameReq = isBaseGameRequirement(game.access);
  const isCommercialPurchaseOnly = directPurchaseRequired(game.access);
  const installEmphasis = buy && !isBaseGameReq ? "secondary" : "primary";
  const affiliates = await getStoreAffiliateMap();
  return (
    <>
      {initiallyInLibrary ? (
        <PlayCta game={game} installed size="lg" />
      ) : choosable ? (
        <Link
          href="#editions"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-play px-7 text-base font-bold text-play-foreground shadow-[0_0_24px_-6px_var(--play)] transition-all hover:brightness-110 active:translate-y-px"
        >
          <Play className="size-5" />
          Choose an edition
        </Link>
      ) : isCommercialPurchaseOnly ? null : (
        <PlayCta game={game} size="lg" emphasis={installEmphasis} />
      )}
      {!initiallyInLibrary ? (
        <GetGameStoreButtons game={game} size="lg" affiliates={affiliates} />
      ) : null}
      {!initiallyInLibrary && <LocateGameButton slug={game.slug} size="lg" label="Add to Library" />}
      <GameHeroPartyButton game={game} />
    </>
  );
}

export function GameHeroActionsFallback({
  game,
  choosable,
}: {
  game: Game;
  choosable: boolean;
}) {
  const buy = bestPurchase(game.access);
  const isBaseGameReq = isBaseGameRequirement(game.access);
  const isCommercialPurchaseOnly = directPurchaseRequired(game.access);
  return (
    <>
      {choosable ? (
        <Link
          href="#editions"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-play px-7 text-base font-bold text-play-foreground shadow-[0_0_24px_-6px_var(--play)] transition-all hover:brightness-110 active:translate-y-px"
        >
          <Play className="size-5" />
          Choose an edition
        </Link>
      ) : isCommercialPurchaseOnly ? null : (
        <PlayCta game={game} size="lg" emphasis={buy && !isBaseGameReq ? "secondary" : "primary"} />
      )}
      {/* Omit Get Game here — GameHeroActions hides it once library membership resolves. */}
      <LocateGameButton slug={game.slug} size="lg" label="Add to Library" />
      <GameHeroPartyButton game={game} />
    </>
  );
}

export async function GameIncompatibilityBannerAsync({ game }: { game: Game }) {
  return <GameIncompatibilityBanner game={game} />;
}

export async function GameTabCount({
  gameSlug,
  kind,
}: {
  gameSlug: string;
  kind: "discussion" | "reviews";
}) {
  const count =
    kind === "discussion"
      ? await safeQuery(
          async () =>
            DiscussionTopic.countDocuments({
              gameSlug,
              ...await resolvedGameUgcFilter(gameSlug),
              status: { $ne: "removed" },
            }),
          0
        )
      : await safeQuery(
          async () => Review.countDocuments({ gameSlug, ...await resolvedGameUgcFilter(gameSlug) }),
          0
        );
  if (count <= 0) return null;
  return <span className="ml-1 text-xs font-normal text-muted-foreground">{count}</span>;
}

export async function GameEditionsBlock({
  game,
  editions,
}: {
  game: Game;
  editions: Edition[];
}) {
  const settled = await Promise.allSettled(
    editions.map((e) => getEditionLiveStats(game.slug, e.slug))
  );
  const playingNowBySlug: Record<string, number> = {};
  editions.forEach((e, i) => {
    const r = settled[i];
    if (r?.status === "fulfilled") {
      playingNowBySlug[e.slug] = r.value.playingNow;
    }
  });
  return (
    <EditionsSection game={game} editions={editions} playingNowBySlug={playingNowBySlug} />
  );
}

export async function GameWhyIssueLink({ gameSlug }: { gameSlug: string }) {
  const issue = await issueForGame(gameSlug);
  if (!issue) return null;
  return (
    <p className="mt-3 text-sm">
      <Link
        href={`/weekly/${issue.slug}`}
        className="font-semibold text-primary hover:underline"
      >
        Featured in PlayBound Weekly, week {issue.week} of {issue.year} →
      </Link>
    </p>
  );
}

export async function GameSimilarBlock({ game }: { game: Game }) {
  const includeTesting = await viewerCanSeeTesting();
  const [allGames, { mode, tiers }] = await Promise.all([
    listGames({ includeTesting }),
    getDiscoveryContext(),
  ]);
  const similar = filterGamesByMode(
    allGames.filter((g) => g.slug !== game.slug && g.genres.some((genre) => game.genres.includes(genre))),
    mode,
    tiers
  ).slice(0, 20);
  if (similar.length === 0) return null;
  return (
    <section>
      <h2 className="mb-4 text-lg font-bold">More Like This</h2>
      {/*
       * Do not load the catalog-wide activity snapshot here. A single game
       * page should query that game, not fan out to every provider merely to
       * decorate recommendation cards with transient player counts.
       */}
      {/* Card-sized projections: full records were ~160 KB of page payload. */}
      <CompatibleMoreLikeThis games={similar.map(toHomeCardGame)} />
    </section>
  );
}

export function GameSimilarFallback() {
  return (
    <section>
      <h2 className="mb-4 text-lg font-bold">More Like This</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Pulse key={i} className="aspect-[16/10] w-full rounded-xl" />
        ))}
      </div>
    </section>
  );
}

export async function GameActivityAside({ gameSlug }: { gameSlug: string }) {
  const [liveStats, topPlayers] = await Promise.all([
    getGameLiveStats(gameSlug).catch(() => null),
    getGameTopPlayers(gameSlug).catch(() => []),
  ]);
  if (!liveStats) return null;
  const installTotal = liveStats.installsAllTime ?? 0;
  return (
    <ActivityStatsCard
      playingNow={liveStats.playingNow}
      topPlayers={topPlayers}
      rows={[
        { label: "Players this month", value: liveStats.playersThisMonth },
        ...(liveStats.launcherPlayers
          ? [{ label: "Playing via PlayBound", value: liveStats.launcherPlayers }]
          : []),
        ...(liveStats.multiplayerPlayers > 0
          ? [{ label: "On multiplayer servers", value: liveStats.multiplayerPlayers }]
          : []),
        ...(liveStats.serverCount > 0
          ? [{ label: "Live servers", value: liveStats.serverCount }]
          : []),
        ...(installTotal > 0 ? [{ label: "Installs", value: installTotal }] : []),
        ...(liveStats.installsThisMonth > 0
          ? [{ label: "Installs this month", value: liveStats.installsThisMonth }]
          : []),
      ]}
    />
  );
}

export function GameActivityAsideFallback() {
  return <Pulse className="h-48 w-full rounded-xl" />;
}

export async function GameCommunityAside({ game }: { game: Game }) {
  const presence = await getDiscordPresence(game.communityLinks?.playboundDiscord?.guildId);
  return (
    <CommunityCard
      gameSlug={game.slug}
      gameTitle={game.title}
      communityLinks={game.communityLinks}
      presence={presence}
    />
  );
}

export async function GameFeaturingAside({ gameSlug }: { gameSlug: string }) {
  const featuring = await collectionsFeaturing(gameSlug);
  if (featuring.length === 0) return null;
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Featured in
      </p>
      <div className="mt-2 space-y-1.5">
        {featuring.map((c) => (
          <Link
            key={c.slug}
            href={`/collections/${c.slug}`}
            className="block text-sm font-medium hover:text-primary hover:underline"
          >
            {c.title}
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Owned games retain physical offers without a purchase prompt. */
export async function GameCommerceSection({
  game,
  affiliates,
}: {
  game: Game;
  affiliates?: StoreAffiliateMap;
}) {
  const [{ initiallyInLibrary }, copies] = await Promise.all([resolveInitiallyInLibrary(game.slug), physicalCopiesByPlatform(game, affiliates)]);
  return <GameCommerce copies={copies.pc} macCopies={copies.mac} game={game} affiliates={affiliates} marketplaceOnly={initiallyInLibrary} />;
}
