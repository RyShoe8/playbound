"use client";

import { useState } from "react";
import Image from "next/image";
import { Gift, ExternalLink, Clock } from "@/components/icons";
import type { FreeOfferRecord } from "@/lib/freeOffers/types";
import {
  cleanDealTitle,
  upgradeCoverImage,
  formatDetailedTimeLeft,
  inferGameGenres,
} from "@/lib/dealsShared";
import {
  offerTypeLabel,
  claimCtaLabel,
  expirationLabel,
  storeShortName,
  storeColor,
} from "@/lib/freeOffers/labels";
import { cn } from "@/lib/utils";
import { useIncompatibilityLabel } from "@/components/compatibility/useFilteredGames";
import { offerToGameLike } from "@/lib/freeOffers/compatibility";

// ── Store icons (inline SVG paths for zero-dependency rendering) ─────────

function StoreIcon({ store, className }: { store: string; className?: string }) {
  return (
    <span
      className={cn("inline-flex size-4 items-center justify-center rounded-sm text-[9px] font-bold text-white", className)}
      style={{ background: storeColor(store as FreeOfferRecord["store"]) }}
    >
      {store === "epic" && "E"}
      {store === "steam" && "S"}
      {store === "gog" && "G"}
      {store === "prime_gaming" && "P"}
      {store === "alienware_arena" && "A"}
    </span>
  );
}

function humanizeGameSlug(slug: string): string {
  return slug
    .replace(/[-_][a-f0-9]{5,}$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

// ── FreeGameCard ─────────────────────────────────────────────────────────

export function FreeGameCard({
  offer,
  className,
  landscape = false,
}: {
  offer: FreeOfferRecord;
  className?: string;
  landscape?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const metaTitle = offer.metadata?.title as string | undefined;
  const rawTitle =
    (metaTitle && !/^[0-9a-f]{16,}$/i.test(metaTitle) ? metaTitle : null) ||
    (offer.unmatchedTitle && !/^[0-9a-f]{16,}$/i.test(offer.unmatchedTitle)
      ? offer.unmatchedTitle
      : null) ||
    (offer.gameSlug && !/^[0-9a-f]{16,}$/i.test(offer.gameSlug)
      ? humanizeGameSlug(offer.gameSlug)
      : null) ||
    (offer.store === "epic"
      ? "Epic Free Game"
      : offer.store === "steam"
      ? "Steam Free Game"
      : "Free Game Deal");
  const displayTitle = cleanDealTitle(rawTitle);
  const coverImage = upgradeCoverImage(offer.coverImage);
  const expiry = formatDetailedTimeLeft(offer.endDate) || expirationLabel(offer.endDate);
  const genres = offer.genres?.length ? offer.genres : inferGameGenres(displayTitle);
  const typeLabel = offerTypeLabel(offer.offerType, offer.store);
  const ctaLabel = claimCtaLabel(offer.store);
  const keyCounts = offer.store === "alienware_arena"
    ? offer.metadata?.remainingKeysByRegion as Record<string, unknown> | undefined
    : undefined;
  const remaining = ([["US","US"],["CA","CA"],["GB","UK"]] as const).flatMap(([region,label]) => {
    const count = keyCounts?.[region];
    return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? [{label,count}] : [];
  });
  const incompLabel = useIncompatibilityLabel(offerToGameLike(offer));

  return (
    <div
      className={cn(
        "free-game-card group flex h-full shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-border bg-card transition-all duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)]",
        landscape ? "w-full" : "w-[250px] sm:w-[276px]",
        className
      )}
    >
      {/* ── 3:4 Poster Art ─────────────────────────────────────────── */}
      <div className={cn("free-game-art relative w-full shrink-0 overflow-hidden bg-secondary", landscape ? "aspect-[16/9]" : "aspect-[3/4]")}>
        {coverImage && !imgFailed ? (
          <Image
            src={coverImage}
            alt={`${displayTitle} cover art`}
            fill
            sizes={landscape ? "(min-width: 1024px) 300px, (min-width: 640px) 45vw, 90vw" : "(max-width: 640px) 250px, 276px"}
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            onError={() => setImgFailed(true)}
            unoptimized
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Gift className="size-10 text-muted-foreground/40" />
          </div>
        )}

        {/* Top-left Store badge */}
        <div className="absolute top-2 left-2 z-20">
          <span
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm"
            style={{
              background: `color-mix(in oklch, ${storeColor(offer.store)}, transparent 20%)`,
            }}
          >
            <StoreIcon store={offer.store} className="size-3" />
            {storeShortName(offer.store)}
          </span>
        </div>

        {/* Top-right Offer badge */}
        <div className="free-offer-badge absolute top-2 right-2 z-20">
          <span className="rounded-md bg-play/90 px-2 py-0.5 text-[10px] font-bold text-play-foreground shadow-sm backdrop-blur-sm">
            {typeLabel}
          </span>
        </div>

        {/* Incompatibility badge */}
        {incompLabel && (
          <div className="absolute bottom-2 left-2 z-20">
            <span className="rounded-md border border-border/80 bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
              {incompLabel}
            </span>
          </div>
        )}
      </div>

      {/* ── Bottom Body ───────────────────────────────────────────── */}
      <div className={cn("flex flex-1 flex-col justify-between border-t border-border/70 bg-card/90 p-3", landscape && "min-h-36")}>
        <div>
          <p className="line-clamp-1 text-sm font-bold text-foreground">
            {displayTitle}
          </p>
          {genres.length > 0 && (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
              {genres.slice(0, 3).join(" · ")}
            </p>
          )}

          <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
            {offer.retailPrice ? (
              <p>
                <span className="text-muted-foreground line-through">
                  {offer.retailPrice}
                </span>{" "}
                <span className="font-bold text-play">FREE</span>
              </p>
            ) : (
              <span className="font-bold text-play">100% FREE</span>
            )}
            {expiry && (
              <p className="flex items-center gap-1 text-[11px] font-medium text-amber-400">
                <Clock className="size-3" />
                {expiry}
              </p>
            )}
          </div>
          {remaining.length > 0 && (
            <div className="mt-2" aria-label="Alienware keys left by region; account tier restrictions may apply">
              <p className="mb-1 text-xs font-semibold text-muted-foreground">Keys left · account tier may apply</p>
              <div className="flex flex-wrap gap-1.5">
                {remaining.map(({label, count}) => (
                  <span
                    key={label}
                    className="free-key-count inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-sm font-bold text-amber-200"
                  >
                    {label} <span>{count.toLocaleString()}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* CTA */}
        <a
          href={offer.claimUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 flex h-8 items-center justify-center gap-1.5 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 active:translate-y-px text-xs font-bold transition-colors"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink className="size-3" />
          {ctaLabel}
        </a>
      </div>
    </div>
  );
}

/** Horizontally scrolling row for free game cards. */
export function FreeGameCardRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="phone-shelf no-scrollbar -mx-1 flex snap-x items-stretch gap-4 overflow-x-auto px-1 pt-1 pb-2">
      {children}
    </div>
  );
}
