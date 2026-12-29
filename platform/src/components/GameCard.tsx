"use client";

import { multiPassPublic } from "@/lib/multiPass/visibility";
import {MultiPassMark} from "./MultiPassBadge";
import {PartyAccess} from "./PartyAccess";
import { useLauncherOs } from "@/hooks/useLauncherOs";
import { useLauncherKnown } from "@/components/LauncherKnownContext";

import { useState } from "react";
import Link from "next/link";
import { Download, Loader2, MonitorPlay, Play } from "@/components/icons";
import type { Game } from "@/lib/data/types";
import type { DiscoverListingGame } from "@/lib/discoverListing";
import { isBrowserGame } from "@/lib/gameLaunch";
import { launcherInstallUrl, launcherPlayUrl } from "@/lib/launcher";
import {
  launcherDownloadUrlForOs,
  launcherOsLabel,
} from "@/lib/launcherDownload";
import {
  openPlayboundDeepLink,
} from "@/lib/openPlayboundDeepLink";
import { useTelemetry } from "@/lib/telemetry";
import { GameArt } from "./GameArt";
import { Badge } from "./ui/bits";
import { cn } from "@/lib/utils";
import { TelemetryAnchor } from "@/components/TelemetryAnchor";
import { MobileOutboundCta } from "@/components/MobileOutboundCta";
import { CardCategoryTags } from "@/components/CardCategoryTags";
import { supportsController } from "@/lib/controller/support";
import { supportsOnlineMultiplayer } from "@/lib/multiplayer/support";
import { useIncompatibilityLabel } from "@/components/compatibility/useFilteredGames";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { useGameTier } from "@/components/AccessTiersProvider";
import { accessPriceLabel } from "@/lib/access/discoveryMode";
import { cardSale } from "@/lib/access/offers";
import { SaleBadge } from "@/components/SaleBadge";
import { useLibraryPriceLabel } from "@/hooks/useLibraryMembership";
import { directPurchaseRequired, isBaseGameRequirement } from "@/lib/access/resolver";
import {
  parseMobileOs,
  resolveMobileOutbound,
  shouldOfferLauncher,
} from "@/lib/mobilePlay";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { withOutboundUtm } from "@/lib/utm";
import { formatEditionChipName } from "@/lib/data/editionChips";
import { useEditionChips } from "@/components/EditionChipsProvider";
import { GameDownloadChoiceModal } from "@/components/GameDownloadChoiceModal";
import { cardInfo, InfoButton } from "./catalog/CardInfo";

import { downloadSize as sizeLabel } from "@/lib/downloadSize";

const ctaSizes = {
  sm: "h-8 px-3 text-xs",
  md: "h-9 px-4 text-sm",
  lg: "h-12 px-7 text-base",
};

/** The fields PlayCta reads, so card-sized projections can use it too. */
export type PlayCtaGame = Pick<Game,
  "slug" | "title" | "multiPassExclusive" | "access" | "website" | "browserPlayable" | "launchMethods" | "androidStoreUrl" | "iosStoreUrl"
> & { launcherInstall?: { kind?: string; url?: string; enabled?: boolean } | Game["launcherInstall"] };

export function PlayCta({
  game,
  size = "md",
  emphasis = "primary",
  installed,
  editionSlug,
}: {
  game: PlayCtaGame;
  size?: "sm" | "md" | "lg";
  emphasis?: "primary" | "secondary";
  installed?: boolean;
  editionSlug?: string;
}) {
  const { device } = useCompatibilityFilter();
  const { track } = useTelemetry();
  const [status, setStatus] = useState<"idle" | "trying" | "downloaded">("idle");
  const [showDownloadChoice, setShowDownloadChoice] = useState(false);
  const os = useLauncherOs();
  const launcherKnown = useLauncherKnown();
  const isInstalled = Boolean(installed || (game as { installed?: boolean }).installed);
  const paid = !!game.multiPassExclusive || directPurchaseRequired(game.access);
  const oneClickInstall = Boolean(
    game.launcherInstall?.kind &&
    game.launcherInstall.kind !== "external" &&
    game.launcherInstall.enabled !== false
  );
  const installLabel = isInstalled ? "Play" : paid || oneClickInstall ? "Install" : "Get It Free";


  const className = cn(
    "inline-flex items-center gap-2 rounded-full font-bold transition-all hover:brightness-110 active:translate-y-px cursor-pointer select-none",
    emphasis === "secondary"
      ? "border border-border bg-secondary text-foreground"
      : "bg-play text-play-foreground shadow-[0_0_24px_-6px_var(--play)]",
    ctaSizes[size]
  );
  const iconClass = cn(size === "lg" ? "size-5" : "size-4");

  // Phones/tablets: browser, store, or official site — never the desktop launcher path.
  if (!shouldOfferLauncher(device.type)) {
    const mobileOs =
      typeof navigator !== "undefined" ? parseMobileOs(navigator.userAgent) : "other";
    const outbound = resolveMobileOutbound(game, mobileOs);
    return (
      <MobileOutboundCta
        game={game}
        outbound={outbound}
        surface="mobile_cta"
        className={className}
      />
    );
  }

  if (isBrowserGame(game)) {
    const href = withOutboundUtm(game.website, {
      campaign: "game_card",
      content: game.slug,
    });
    return (
      <TelemetryAnchor
        href={href}
        target="_blank"
        rel="noreferrer"
        className={className}
        event="official_download_clicked"
        properties={{ gameSlug: game.slug, url: href }}
      >
        <MonitorPlay className={iconClass} />
        {paid ? "Play" : "Play Free"}
      </TelemetryAnchor>
    );
  }

  const externalClaimUrl =
    !isInstalled &&
    !paid &&
    game.launcherInstall?.kind === "external" &&
    /^https:\/\//i.test(game.launcherInstall.url || "")
      ? game.launcherInstall.url
      : null;
  if (externalClaimUrl) {
    const href = withOutboundUtm(externalClaimUrl, {
      campaign: "game_get",
      content: game.slug,
    });
    return (
      <TelemetryAnchor
        href={href}
        target="_blank"
        rel="noreferrer"
        className={className}
        event="official_download_clicked"
        properties={{ gameSlug: game.slug, url: href, source: "play_cta" }}
      >
        <Download className={iconClass} />
        Get It Free
      </TelemetryAnchor>
    );
  }

  const downloadUrl = launcherDownloadUrlForOs(os);
  const osLabel = launcherOsLabel(os);
  const deepLink = isInstalled ? launcherPlayUrl(game.slug, editionSlug) : launcherInstallUrl(game.slug, editionSlug);

  function handleInstall(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    // Signing into the website does not mean the desktop launcher is installed.
    if (!isInstalled && !paid && (!launcherKnown || !oneClickInstall)) {
      setShowDownloadChoice(true);
      return;
    }
    openLauncher();
  }

  function openLauncher() {
    setShowDownloadChoice(false);
    void track(isInstalled ? "play_clicked" : "install_clicked", {
      gameSlug: game.slug,
      source: "play_cta",
    });
    setStatus("trying");
    openPlayboundDeepLink(deepLink, {
      downloadUrl,
      autoDownload: !isInstalled && !launcherKnown,
      onResult: (result) => {
        if (result === "download") {
          setStatus("downloaded");
          setTimeout(() => setStatus("idle"), 6000);
        } else {
          setTimeout(() => setStatus("idle"), 2500);
        }
      },
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstall}
        disabled={status === "trying"}
        className={className}
        title={isInstalled ? `Play ${game.title}` : paid || oneClickInstall ? `Install ${game.title} with PlayBound Launcher` : `Get ${game.title} free`}
      >
        {status === "trying" ? (
          <>
            <Loader2 className={cn(iconClass, "animate-spin")} />
            Opening…
          </>
        ) : status === "downloaded" ? (
          <>
            <Download className={iconClass} />
            Downloading {osLabel}…
          </>
        ) : isInstalled ? (
          <>
            <Play className={iconClass} />
            {size === "lg" ? "Play Now" : "Play"}
          </>
        ) : (
          <>
            <Download className={iconClass} />
            {installLabel}
          </>
        )}
      </button>
      {showDownloadChoice && <GameDownloadChoiceModal
        slug={game.slug}
        title={game.title}
        os={os}
        website={game.website}
        onLauncher={openLauncher}
        onClose={() => setShowDownloadChoice(false)}
      />}
    </>
  );
}

export function LaunchBadge({ game }: { game: DiscoverListingGame }) {
  const { track } = useTelemetry();

  if (isBrowserGame(game)) {
    const href = withOutboundUtm(game.website, {
      campaign: "game_card",
      content: game.slug,
    });
    return (
      <button
        type="button"
        className="relative z-20"
        title={`Play ${game.title}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void track("official_download_clicked", {
            gameSlug: game.slug,
            url: href,
            source: "card_play",
          });
          window.open(href, "_blank", "noopener,noreferrer");
        }}
      >
        <Badge tone="play">
          <MonitorPlay className="size-3" /> Play
        </Badge>
      </button>
    );
  }

  return (
    <Badge tone="neutral">
      <Download className="size-3" /> {sizeLabel(game.sizeMB)}
    </Badge>
  );
}

function IncompatibleCorner({ game }: { game: DiscoverListingGame }) {
  const label = useIncompatibilityLabel(game);
  if (!label) return null;
  return (
    <span className="rounded-md border border-border/80 bg-black/70 px-1.5 py-0.5 text-xs font-bold text-white backdrop-blur-sm md:text-[10px]">
      {label}
    </span>
  );
}

export function GameCard({
  game,
  className,
  playingNow,
  hideLibraryBadge,
}: {
  game: DiscoverListingGame;
  hideLibraryBadge?: boolean;
  className?: string;
  playingNow?: number;
}) {
  const count = playingNow ?? 0;
  const partySlug = game.parentGameSlug || game.slug;
  const canParty = game.editionSlug ? game.partyLaunchable !== false && game.editionParty : game.partyLaunchable ?? supportsOnlineMultiplayer(game);
  const partyQuery = new URLSearchParams({ game: partySlug });
  if (game.editionSlug) partyQuery.set("edition", game.editionSlug);
  const isBaseGameReq = isBaseGameRequirement(game.access);
  const tier = useGameTier(game.parentGameSlug || game.slug);
  const price = useLibraryPriceLabel(
    game.editionSlug ? "" : isBaseGameReq ? "FREE" : accessPriceLabel(tier.fromPriceCents, tier.tier, tier.priceSource),
    game.parentGameSlug || game.slug,
    game.editionSlug
  );
  const sale = game.multiPassExclusive || game.editionSlug || isBaseGameReq || price === "IN LIBRARY" ? null : cardSale(game.access, tier.fromPriceCents);
  const editionChips = useEditionChips(game.parentGameSlug || game.slug);
  const displayEditions = game.editionSlug ? [] : editionChips;

  return (
    <div
      /*
       * Whether this game runs on a phone, decided on the server.
       *
       * The server has no device to filter for — the layout is static, and
       * useDevice only resolves after hydration — so every listing renders the
       * desktop set. On a phone that is 74 of 94 published games appearing and
       * then vanishing. A media query on this attribute hides them at first
       * paint instead, with no cookie, no inline script, and no cost to the
       * prerendered HTML. globals.css has the rule.
       */
      data-pb-info={cardInfo({ title: game.title, kind: game.shortLabel || (game.editionSlug ? "Edition" : "Game"),
        about: game.tagline, parent: game.parentGameTitle, year: game.releaseYear, platforms: game.platforms,
        genres: game.genres, features: game.features, playing: count, maxPlayers: game.editionSlug ? undefined : game.maxPlayers })}
      data-mobile-compat={isGameCompatible(game, "mobile") ? "true" : "false"}
      className={cn(
        "new-game-card group flex h-full shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-border bg-card transition-all duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)]",
        className
      )}
    >
      <InfoButton title={game.title} />
      <Link href={`/games/${game.slug}`} className="flex flex-1 flex-col">
      <div className="new-card-art relative w-full shrink-0 overflow-hidden">
        <GameArt game={game} edition={!!game.editionSlug} className="size-full" />
        {/* Top-left stack: device warning, then the sale pill under it. */}
        <div className="absolute top-2 left-2 z-20 flex flex-col items-start gap-1">
          <IncompatibleCorner game={game} />
          {sale ? (
            <span className="rounded-md bg-play px-2 py-1 text-sm leading-none font-extrabold text-play-foreground shadow-[0_0_18px_-4px_var(--play)]">
              −{sale.percentOff}%
            </span>
          ) : null}
        </div>
        <div className="pb-card-launch absolute top-2 right-2 z-20">
          <LaunchBadge game={game} />
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-between gap-2 border-t border-border/70 bg-card/90 px-2.5 py-2">
        <div className="min-w-0 flex-1">
          {game.shortLabel && <span className="pb-edition-id">{game.shortLabel}</span>}
          <h3 className="new-card-title">{game.title}</h3>
          {game.editionSlug && game.parentGameTitle && (
            <p className="text-xs font-semibold text-muted-foreground [overflow-wrap:anywhere]">
              <span className="sr-only">Base game </span>{game.parentGameTitle}
            </p>
          )}
          {game.multiPassExclusive ? (
            <p className="inline-flex items-center gap-1 text-xs font-bold">{multiPassPublic ? <><MultiPassMark size={16}/>Multi Pass</> : "Exclusive"}</p>
          ) : sale ? (
            <p className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide md:text-[11px]">
              <span className="text-play">{price}</span>
              <span className="font-semibold text-muted-foreground line-through">
                {accessPriceLabel(sale.listPriceCents)}
              </span>
              <SaleBadge percentOff={sale.percentOff} />
            </p>
          ) : price && !(hideLibraryBadge && price === "IN LIBRARY") ? (
            <p
              className={cn(
                "text-xs font-extrabold tracking-wide md:text-[11px]",
                price === "IN LIBRARY" ? "text-play" : "text-muted-foreground"
              )}
            >
              {price}
            </p>
          ) : null}
          <CardCategoryTags
            genres={game.genres}
            features={game.features}
            tags={game.tags}
            controller={supportsController(game)}
            size="sm"
            max={3}
            className="mt-1.5 min-w-0"
          />
          {displayEditions.length > 0 ? (
            <div className="mt-1 flex flex-wrap items-center gap-1 text-xs md:text-[11px]">
              <span className="font-bold text-primary/75">Editions:</span>
              {displayEditions.slice(0, 2).map((e) => (
                <span
                  key={e.slug}
                  className="max-w-[110px] truncate rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-semibold text-foreground/80 leading-tight"
                  title={e.name}
                >
                  {formatEditionChipName(e.name)}
                </span>
              ))}
              {displayEditions.length > 2 ? (
                <span className="font-medium text-muted-foreground">
                  +{displayEditions.length - 2}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        {count > 0 ? (
          <p className="mt-0.5 flex shrink-0 items-center gap-1.5 tabular-nums text-xs font-semibold text-muted-foreground md:text-[11px]">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/70 opacity-60" />
              <span className="relative inline-flex size-1.5 rounded-full bg-emerald-400" />
            </span>
            {count.toLocaleString()} playing
          </p>
        ) : null}
      </div>
      </Link>
      {canParty && (
        <PartyAccess game={{...game, slug: partySlug}} tier={tier} standalone={game.standaloneParty}>
        <Link
          href={`/friends?${partyQuery}`}
          className="phone-hide m-2.5 mt-0 rounded-lg bg-primary px-3 py-2 text-center text-sm font-bold text-primary-foreground transition hover:opacity-90 md:text-xs"
        >
          Start Party
        </Link></PartyAccess>
      )}
    </div>
  );
}
