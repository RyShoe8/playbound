import { PartyLink } from "@/components/friends/PartyWorkspace";
import { launcherOpenFolderUrl, launcherUninstallUrl } from "@/lib/launcher";
import { editionInstalledFrom } from "@/lib/editionInstalled";
import { ownedSources } from "@/lib/library/ownedSources";
import { SendToPC } from "@/components/launch/SendToPC";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import {mayPlay} from "@/lib/multiPass/access";
import {MultiPassMark} from "@/components/MultiPassBadge";
import {PartyAccess} from "@/components/PartyAccess";
import {gameAccessTiers,tierFor} from "@/lib/access/tiers";
import {needsPcDisc} from "@/lib/access/discOnly";
import {ebaySearchLink} from "@/lib/commerce/marketplaceSearch";
import {TelemetryAnchor} from "@/components/TelemetryAnchor";
import { physicalCopies, physicalCopiesByPlatform } from "@/lib/commerce/physicalCopies";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { SaveGameButton } from "@/components/SaveGameButton";
import { toHomeCardGame } from "@/lib/discoverListing";
import { cache } from "react";
import { gamePageSession } from "./session";
import { inPreview } from "@/lib/preview";
import { hasChoosableEditions } from "@/lib/editionTypes";
import { similarGamesFor } from "@/lib/recommendations/similarGames.server";
import { Play, Users, Settings2 } from "@/components/icons";
import dbConnect from "@/lib/db";
import DiscussionTopic from "@/lib/models/DiscussionTopic";
import Review from "@/lib/models/Review";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { collectionsFeaturing, listGames } from "@/lib/catalog";
import { getDiscoveryContext } from "@/lib/access/discover";
import { filterGamesByMode } from "@/lib/access/discoveryMode";
import { getEditionLiveStats } from "@/lib/liveActivity";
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
import { directPurchaseRequired, gameRequiresPurchase, isBaseGameRequirement } from "@/lib/access/resolver";
import { getStoreAffiliateMap } from "@/lib/commerce/affiliates";
import { Badge } from "@/components/ui/bits";
import { CompatibleMoreLikeThis } from "@/components/CompatibleGameCardGrid";
import { EditionsSection } from "@/components/editions/EditionsSection";
import { GameIncompatibilityBanner } from "@/components/GameIncompatibilityBanner";
import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { editionSupportsPartyPlay, supportsOnlineMultiplayer } from "@/lib/multiplayer/support";

/** Sits with the main actions on a computer. On phones it moves below them, beside the multiplayer details. */
export async function GameHeroPartyButton({ game, phone, edition }: { game: Game; phone?: boolean; edition?: Edition }) {
  if (!(game.partyLaunchable ?? supportsOnlineMultiplayer(game))) return null;
  return (
    <PartyAccess game={game} tier={tierFor(await gameAccessTiers(),game.slug)}>
    <PartyLink
      href={"/friends?" + new URLSearchParams({game: game.slug, ...(edition && editionSupportsPartyPlay(edition) ? {edition: edition.slug} : {})})}
      className={cn("inline-flex h-12 items-center gap-2 rounded-full border border-border bg-secondary px-7 text-base font-bold text-foreground transition hover:bg-secondary/80", phone ? "phone-only" : "phone-hide")}
    >
      <Users className="size-5" aria-hidden />
      Start Party
    </PartyLink></PartyAccess>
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

const resolveInitiallyInLibrary = cache(async function resolveInitiallyInLibrary(slug: string): Promise<{
  signedIn: boolean;
  initiallyInLibrary: boolean;
  installedEdition?: string;
  installedCount?: number;
}> {
  const session = await gamePageSession();
  if (!session?.user?.id) return { signedIn: false, initiallyInLibrary: false };
  try {
    await dbConnect();
    const row = await LibraryEntry.findOne({
      userId: session.user.id,
      gameSlug: slug,
      platform: { $in: ["desktop", null] },
    })
      .select("installed editionSlug installedEditions")
      .lean<{installed?:boolean; editionSlug?:string; installedEditions?:string[]}>();
    return {
      signedIn: true, initiallyInLibrary: Boolean(row),
      installedCount: row?.installed ? Math.max(1, new Set([...(row.installedEditions ?? []), row.editionSlug].filter(Boolean)).size) : 0,
      installedEdition: row?.installed ? row.editionSlug || row.installedEditions?.[0] || "official" : undefined,
    };
  } catch {
    return { signedIn: true, initiallyInLibrary: false };
  }
});

async function ownedGameSlugs(): Promise<Set<string>> {
  const userId = (await gamePageSession())?.user?.id;
  if (!userId) return new Set();
  const rows = await safeQuery(() => LibraryEntry.find({ userId }).select("gameSlug").lean<{ gameSlug: string }[]>(), []);
  return new Set(rows.map((row) => row.gameSlug));
}

function Pulse({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-muted/50 ${className ?? ""}`} />;
}

export async function GameHeroInLibraryBadge({ slug }: { slug: string }) {
  const { signedIn, initiallyInLibrary } = await resolveInitiallyInLibrary(slug);
  if (!signedIn || !initiallyInLibrary) return null;
  return <Badge tone="play">In Library</Badge>;
}

/** Hero CTAs that need library membership — keep Play ready without waiting. */
export async function GameHeroActions({
  game,
  choosable, hasBase, editions = [],
}: {
  game: Game;
  editions?: Edition[];
  choosable: boolean;
  hasBase?: boolean;
}) {
  const { initiallyInLibrary,signedIn,installedEdition,installedCount } = await resolveInitiallyInLibrary(game.slug);
  const activeEdition = editions.find(ed => ed.slug === installedEdition);
  const installedName = activeEdition?.name;
  const art = activeEdition?.branding.heroImage || game.coverImage;
  const editionPicker = installedEdition && choosable && editions.length > 0 && (
    <Link className="desk-choice" href={`/games/${game.slug}?tab=editions`}>
      {art && <span aria-hidden="true" className="desk-edition-art" style={{backgroundImage:"url("+JSON.stringify(art)+")"}} />}
      <span><small>{installedCount && installedCount > 1 ? installedCount + " installed editions" : "Installed"}</small>
        {installedName || (installedEdition === "official" || installedEdition === "__base__" ? "Base game" : installedEdition)}</span>
      <strong>Switch edition</strong>
    </Link>
  );
  if(game.multiPassExclusive){
    const included=await mayPlay((await gamePageSession())?.user?.id??null,game.slug);
    return <>
      {multiPassPublic ? <Link href="/multi-pass" className="inline-flex items-center gap-2 font-bold"><MultiPassMark size={24}/>PlayBound Exclusive · Included with Multi Pass</Link> : <span className="font-bold">PlayBound Exclusive</span>}
      {included&&<>{editionPicker}<PlayCta game={game} installed={!!installedEdition} editionSlug={installedEdition} size="lg"/><GameHeroPartyButton game={game}/></>}
    </>;
  }
  const buy = gameRequiresPurchase(game.access) ? bestPurchase(game.access) : null;
  const isBaseGameReq = isBaseGameRequirement(game.access);
  const isCommercialPurchaseOnly = directPurchaseRequired(game.access);
  const installEmphasis = buy && !isBaseGameReq ? "secondary" : "primary";
  const affiliates = await getStoreAffiliateMap();
  const discOnly=needsPcDisc(game.slug);
  const connected=signedIn&&!initiallyInLibrary&&!discOnly&&!isBaseGameReq&&isCommercialPurchaseOnly
    ?await safeQuery(async()=>{
      const owner=(await gamePageSession())?.user?.id;
      return !!owner&&(await ownedSources(owner,false)).libraries.some(list=>list.games.some(g=>g.catalogSlug===game.slug));
    },false):false;
  const offers=discOnly && !initiallyInLibrary ? await physicalCopies(game,affiliates) : [];
  const cheapest=offers.slice().sort((a,b)=>a.priceCents-b.priceCents)[0];
  const discLink=discOnly ? cheapest || ebaySearchLink(game,"pc",affiliates) : null;
  return (
    <>
      {editionPicker}
      {installedEdition && <div className="desk-installed phone-hide"><strong>Installed</strong>
        <span id="desk-playtime" data-edition={installedEdition} /></div>}
      {initiallyInLibrary ? (
        <PlayCta game={game} installed={!!installedEdition} editionSlug={installedEdition} size="lg" />
      ) : choosable && !inPreview("catalog") ? (
        <Link
          href="#editions"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-play px-7 text-base font-bold text-play-foreground shadow-[0_0_24px_-6px_var(--play)] transition-all hover:brightness-110 active:translate-y-px"
        >
          <Play className="size-5" />
          View editions
        </Link>
      ) : (isCommercialPurchaseOnly || (choosable && !hasBase)) ? null : (
        <PlayCta game={game} size="lg" emphasis={installEmphasis} />
      )}
      {!initiallyInLibrary && !inPreview("catalog") && choosable && hasBase && !isCommercialPurchaseOnly ? <PlayCta game={game} size="lg" emphasis="secondary" /> : null}
      {connected?<Link className="inline-flex h-12 items-center gap-2 rounded-full bg-play px-7 font-bold text-play-foreground" href={"/library?view=owned&game="+encodeURIComponent(game.slug)}>View your store copies</Link>:!initiallyInLibrary ? (
        discLink ? <TelemetryAnchor href={discLink.url} target="_blank"
          rel={discLink.affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
          className="inline-flex h-12 items-center gap-2 rounded-full bg-play px-6 font-bold text-play-foreground hover:brightness-110"
          event="purchase_clicked" properties={{gameSlug:game.slug,retailer:"eBay",affiliate:discLink.affiliate,surface:cheapest?"physical_copy":"physical_search"}}>
          PC disc on eBay{cheapest ? " · $" + (cheapest.priceCents/100).toFixed(2) : ""}
        </TelemetryAnchor> : <GetGameStoreButtons game={game} size="lg" affiliates={affiliates} />
      ) : null}
      {!initiallyInLibrary && <LocateGameButton slug={game.slug} size="lg" label="Add to Library" />}
      <GameHeroPartyButton game={game} edition={activeEdition} />
      {installedEdition ? (
        <details className="desk-manage phone-hide">
          <summary><Settings2 aria-hidden size={17} />Manage</summary>
          <div>
            <Link href="/library">View library</Link>
            {!activeEdition || activeEdition.virtual || installedEdition === "official" ?
              <a href={launcherOpenFolderUrl(game.slug)}>Open folder</a> :
              <Link href={`/games/${game.slug}/editions/${activeEdition.slug}`}>Edition details</Link>}
            <a href={launcherUninstallUrl(game.slug,installedEdition)}>Uninstall</a>
          </div>
        </details>
      ) : null}
      <SaveGameButton key={String(initiallyInLibrary)} slug={game.slug} signedIn={signedIn} inLibrary={initiallyInLibrary} />
      {inPreview("navigation") && signedIn && <SendToPC target={{gameSlug:game.slug}} title={game.title} />}
    </>
  );
}

export function GameHeroActionsFallback({
  game,
  choosable, hasBase,
}: {
  game: Game;
  choosable: boolean;
  hasBase?: boolean;
}) {
  if(game.multiPassExclusive)return null;
  const buy = gameRequiresPurchase(game.access) ? bestPurchase(game.access) : null;
  const isBaseGameReq = isBaseGameRequirement(game.access);
  const isCommercialPurchaseOnly = directPurchaseRequired(game.access);
  return (
    <>
      {choosable && !inPreview("catalog") ? (
        <Link
          href="#editions"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-play px-7 text-base font-bold text-play-foreground shadow-[0_0_24px_-6px_var(--play)] transition-all hover:brightness-110 active:translate-y-px"
        >
          <Play className="size-5" />
          View editions
        </Link>
      ) : (isCommercialPurchaseOnly || (choosable && !hasBase)) ? null : (
        <PlayCta game={game} size="lg" emphasis={buy && !isBaseGameReq ? "secondary" : "primary"} />
      )}
      {!inPreview("catalog") && choosable && hasBase && !isCommercialPurchaseOnly ? <PlayCta game={game} size="lg" emphasis="secondary" /> : null}
      {/* Omit Get Game here — GameHeroActions hides it once library membership resolves. */}
      <LocateGameButton slug={game.slug} size="lg" label="Add to Library" />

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
  if (!hasChoosableEditions(editions)) return null;
  const userId = (await gamePageSession())?.user?.id;
  const row = userId ? await safeQuery(async () => {
    await dbConnect();
    return LibraryEntry.findOne({userId,gameSlug:game.slug,installed:true,platform:{$in:["desktop",null]}}).select("editionSlug installedEditions").lean<{editionSlug?:string; installedEditions?:string[]}>();
  },null) : null;
  const installed = editions.filter(e => editionInstalledFrom(row,{...e,isDefault:false})).map(e=>e.slug);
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
    <EditionsSection game={game} editions={editions} installed={installed} playingNowBySlug={playingNowBySlug} />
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
        Featured in PlayBound Weekly, week {issue.week} of {issue.year}
      </Link>
    </p>
  );
}

export async function GameSimilarBlock({ game }: { game: Game }) {
  const includeTesting = await viewerCanSeeTesting();
  const [allGames, ranked, { mode, tiers }, owned] = await Promise.all([
    listGames({ includeTesting }),
    similarGamesFor(game.slug, { includeTesting }),
    getDiscoveryContext(),
    ownedGameSlugs(),
  ]);
  const visible = new Map(filterGamesByMode(allGames, mode, tiers).map((item) => [item.slug, item]));
  const matches = ranked.flatMap(({ slug, reason }) => {
    const item = visible.get(slug);
    return item ? [{ ...toHomeCardGame(item), reason }] : [];
  });
  // Something new to play is more use than a game already in the library.
  const similar = [...matches.filter((item) => !owned.has(item.slug)), ...matches.filter((item) => owned.has(item.slug))].slice(0, 20);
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
      <CompatibleMoreLikeThis games={similar} />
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
  if (!gameRequiresPurchase(game.access) && !needsPcDisc(game.slug)) return null;
  const [{ initiallyInLibrary }, copies] = await Promise.all([resolveInitiallyInLibrary(game.slug), physicalCopiesByPlatform(game, affiliates)]);
  if (initiallyInLibrary) return null;
  return <GameCommerce copies={copies.pc} macCopies={copies.mac} game={game} affiliates={affiliates} marketplaceOnly={initiallyInLibrary} />;
}
