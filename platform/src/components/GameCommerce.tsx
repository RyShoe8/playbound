"use client";

import {needsPcDisc} from "@/lib/access/discOnly";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { Game } from "@/lib/data/types";
import type { RetailOffer } from "@/lib/access/types";
import { formatCents, gameRequiresPurchase, isBaseGameRequirement } from "@/lib/access/resolver";
import { activeOffers, bestPurchase, heroPurchases, offerSale } from "@/lib/access/offers";
import { withOutboundUtm } from "@/lib/utm";
import { withStoreAffiliate, type StoreAffiliateMap } from "@/lib/access/storeUrls";
import { TelemetryAnchor } from "@/components/TelemetryAnchor";
import { useGameTier } from "@/components/AccessTiersProvider";
import { cn } from "@/lib/utils";
import { SaleBadge } from "@/components/SaleBadge";
import { ebaySearchLink, type PhysicalCopy } from "@/lib/commerce/marketplaceSearch";
import { useDevice } from "@/hooks/useDevice";

export type { StoreAffiliateMap };

const ctaSizes = {
  sm: "h-8 px-3 text-xs",
  md: "h-9 px-4 text-sm",
  lg: "h-12 px-7 text-base",
};

function purchaseHref(offer: RetailOffer, slug: string, affiliates: StoreAffiliateMap = {}): string {
  const stamp = affiliates[offer.retailer];
  const withUtm = withOutboundUtm(offer.url, { campaign: "game_get", content: slug });
  return withStoreAffiliate(withUtm, {
    affiliate: Boolean(stamp),
    id: stamp?.id,
    param: stamp?.param,
    template: stamp?.template,
    gameSlug: slug,
  });
}

export function GetGameCta({
  game,
  offer,
  size = "md",
  className,
  affiliates,
  asBaseGame = false,
}: {
  game: Game;
  offer?: RetailOffer | null;
  size?: "sm" | "md" | "lg";
  className?: string;
  affiliates?: StoreAffiliateMap;
  /** Shown on an edition page, where `game` is the game the edition needs. */
  asBaseGame?: boolean;
}) {
  const buy = offer ?? bestPurchase(game.access);
  if (!buy) return null;
  const isAffiliate = Boolean(affiliates && affiliates[buy.retailer]);
  const href = purchaseHref(buy, game.slug, affiliates);
  const isBaseGame = asBaseGame || isBaseGameRequirement(game.access);
  const sale = offerSale(buy, game.access);
  return (
    <TelemetryAnchor
      href={href}
      target="_blank"
      rel={isAffiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
      className={cn(
        "inline-flex items-center gap-2 rounded-full font-bold transition-all active:translate-y-px",
        isBaseGame
          ? "border border-border bg-background/80 text-foreground hover:border-play hover:text-play"
          : "bg-play text-play-foreground shadow-[0_0_24px_-6px_var(--play)] hover:brightness-110",
        ctaSizes[size],
        className
      )}
      event="purchase_clicked"
      properties={{
        gameSlug: game.slug,
        retailer: buy.retailer,
        affiliate: isAffiliate,
        priceCents: buy.priceCents,
        onSale: Boolean(sale),
        surface: "get_game_cta",
      }}
    >
      <ExternalLink className={size === "lg" ? "size-5" : "size-4"} />
      {isBaseGame
        ? `Buy Base Game (${buy.retailer}) — ${formatCents(buy.priceCents)}`
        : `Get Game — ${formatCents(buy.priceCents)}`}
      {sale ? (
        <>
          <span className="font-semibold line-through opacity-70">{formatCents(sale.listPriceCents)}</span>
          <SaleBadge percentOff={sale.percentOff} onPlay={!isBaseGame} />
        </>
      ) : null}
    </TelemetryAnchor>
  );
}

function StoreOfferButton({
  game,
  offer,
  size = "md",
  affiliates,
}: {
  game: Game;
  offer: RetailOffer;
  size?: "sm" | "md" | "lg";
  affiliates?: StoreAffiliateMap;
}) {
  const isAffiliate = Boolean(affiliates && affiliates[offer.retailer]);
  const href = purchaseHref(offer, game.slug, affiliates);
  const sale = offerSale(offer, game.access);
  return (
    <TelemetryAnchor
      href={href}
      target="_blank"
      rel={isAffiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border bg-background/80 font-bold text-foreground transition-all hover:border-play hover:text-play active:translate-y-px",
        ctaSizes[size]
      )}
      event="purchase_clicked"
      properties={{
        gameSlug: game.slug,
        retailer: offer.retailer,
        affiliate: isAffiliate,
        priceCents: offer.priceCents,
        surface: "get_game_store",
      }}
    >
      {offer.retailer} — {formatCents(offer.priceCents)}
      {sale ? (
        <>
          <span className="font-semibold text-muted-foreground line-through">{formatCents(sale.listPriceCents)}</span>
          <SaleBadge percentOff={sale.percentOff} />
        </>
      ) : null}
    </TelemetryAnchor>
  );
}

/** Cheapest Get Game plus every other displayed store. */
export function GetGameStoreButtons({
  game,
  size = "md",
  affiliates,
}: {
  game: Game;
  size?: "sm" | "md" | "lg";
  affiliates?: StoreAffiliateMap;
}) {
  const { primary, secondary } = heroPurchases(game.access);
  if (!primary) return null;
  return (
    <>
      <GetGameCta game={game} offer={primary} size={size} affiliates={affiliates} />
      {secondary.map((offer) => (
        <StoreOfferButton
          key={`${offer.retailer}-${offer.url}`}
          game={game}
          offer={offer}
          size={size}
          affiliates={affiliates}
        />
      ))}
    </>
  );
}

/**
 * Verified offers plus optional physical copies.
 */
export function GameCommerce({
  game,
  affiliates,
  copies: pcCopies = [],
  macCopies = [],
  marketplaceOnly = false,
}: {
  game: Game;
  affiliates?: StoreAffiliateMap;
  /** PC releases, shown to Windows and Linux visitors. */
  copies?: PhysicalCopy[];
  /** Mac releases, shown to macOS visitors. */
  macCopies?: PhysicalCopy[];
  marketplaceOnly?: boolean;
}) {
  // Same device detection as the site's platform filter.
  const mac = useDevice().type === "macos";
  const disc = needsPcDisc(game.slug);
  const copies = mac && !disc ? macCopies : pcCopies;
  const search = game.slug !== "firestorm" && game.title?.trim() ? ebaySearchLink(game, mac && !disc ? "mac" : "pc", affiliates) : null;
  const paid = gameRequiresPurchase(game.access);
  const buy = marketplaceOnly ? null : bestPurchase(game.access);
  const sources = marketplaceOnly ? [] : activeOffers(game.access).slice().sort((a, b) => a.priceCents - b.priceCents);
  const tier = useGameTier(game.slug);
  const required = marketplaceOnly ? [] : tier.requires.filter((r) => r.slug && r.slug !== game.slug);

  if ((!paid || marketplaceOnly) && !copies.length && !search && !buy && !sources.length && !required.length) return null;

  const sale = offerSale(buy, game.access);

  return (
    <section
      className={cn(
        "max-w-md rounded-xl border bg-card p-5",
        sale ? "border-play/70 shadow-[0_0_32px_-12px_var(--play)]" : "border-border"
      )}
    >
      {sale ? (
        <p className="-mx-5 -mt-5 mb-4 rounded-t-xl bg-play px-5 py-1.5 text-xs font-extrabold tracking-wide text-play-foreground uppercase">
          On sale at {buy?.retailer} · {sale.percentOff}% off
        </p>
      ) : null}
      <h2 className="text-lg font-bold">{buy ? `Get ${game.title}` : paid && !marketplaceOnly ? `To play ${game.title}` : "Marketplace"}</h2>
      {buy ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <p className={cn("text-3xl font-extrabold tabular-nums", sale && "text-play")}>
            {formatCents(buy.priceCents)}
          </p>
          {sale ? (
            <>
              <p className="pb-1 text-base text-muted-foreground tabular-nums line-through">
                {formatCents(sale.listPriceCents)}
              </p>
              <SaleBadge percentOff={sale.percentOff} className="mb-1.5 text-sm" />
            </>
          ) : null}
        </div>
      ) : !marketplaceOnly && disc && copies.length ? (
        <p className="mt-3 text-3xl font-extrabold tabular-nums">eBay · {formatCents(Math.min(...copies.map(copy=>copy.priceCents)))}</p>
      ) : !marketplaceOnly && game.access?.qualifyingPriceCents ? (
        <p className="mt-3 text-3xl font-extrabold tabular-nums">
          {formatCents(game.access.qualifyingPriceCents)}
        </p>
      ) : null}

      {required.length > 0 ? (
        <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
          {required.map((dep) => (
            <li key={dep.slug}>
              Requires{" "}
              <Link href={`/games/${dep.slug}`} className="font-semibold text-foreground hover:underline">
                {dep.label}
              </Link>
              {dep.currentPriceCents ?? dep.qualifyingPriceCents
                ? ` — ${formatCents(dep.currentPriceCents ?? dep.qualifyingPriceCents)}`
                : ""}
            </li>
          ))}
        </ul>
      ) : null}

      {buy ? (
        <div className="mt-4">
          <GetGameCta game={game} offer={buy} size="lg" affiliates={affiliates} />
        </div>
      ) : null}

      {sources.length > 0 ? (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {sources.map((source) => {
            const isAffiliate = Boolean(affiliates && affiliates[source.retailer]);
            const href = purchaseHref(source, game.slug, affiliates);
            const sourceSale = offerSale(source, game.access);
            return (
              <li key={`${source.retailer}-${source.url}`}>
                <TelemetryAnchor
                  href={href}
                  target="_blank"
                  rel={isAffiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-primary"
                  event="purchase_clicked"
                  properties={{
                    gameSlug: game.slug,
                    retailer: source.retailer,
                    affiliate: isAffiliate,
                    priceCents: source.priceCents,
                    surface: "game_commerce_list",
                  }}
                >
                  <span className="font-semibold">
                    {source.retailer}
                    {isAffiliate ? (
                      <span className="ml-2 text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
                        Partner
                      </span>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-2 tabular-nums">
                    {sourceSale ? (
                      <>
                        <span className="text-xs text-muted-foreground line-through">
                          {formatCents(sourceSale.listPriceCents)}
                        </span>
                        <SaleBadge percentOff={sourceSale.percentOff} />
                      </>
                    ) : null}
                    <span className={cn(sourceSale && "font-bold text-play")}>{formatCents(source.priceCents)}</span>
                  </span>
                </TelemetryAnchor>
              </li>
            );
          })}
        </ul>
      ) : null}

      {copies.length > 0 ? <div className="mt-4 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">Physical copies · eBay</h3>
        {copies.slice(0, 2).map(copy => <TelemetryAnchor
          key={copy.id} href={copy.url} target="_blank"
          rel={copy.affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
          className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm hover:border-primary"
          event="purchase_clicked"
          properties={{ gameSlug: game.slug, retailer: "eBay", affiliate: copy.affiliate, surface: "physical_copy" }}
        >
          <span className="line-clamp-2">{copy.title}</span>
          <strong className="inline-flex items-center gap-1 whitespace-nowrap">{formatCents(copy.priceCents)} <ExternalLink className="size-3" /></strong>
        </TelemetryAnchor>)}
        <p className="mt-2 text-xs text-muted-foreground">
          Includes listed US shipping. Check condition, edition and activation before buying.
          {!paid ? " This game is available to play free. A marketplace purchase is optional." : ""}
          {copies.some(c => c.affiliate) ? " PlayBound may earn a commission from qualifying purchases." : ""}
        </p>
      </div> : search && (
        <div className="mt-4 border-t border-border pt-4">
          <TelemetryAnchor href={search.url} target="_blank" event="purchase_clicked"
            properties={{ gameSlug: game.slug, retailer: "eBay", affiliate: search.affiliate, surface: "physical_search" }}
            rel={search.affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-5 text-sm font-semibold hover:border-primary">
            Search eBay for {mac && !disc ? "Mac" : "PC"} copies <ExternalLink className="size-4" />
          </TelemetryAnchor>
          <p className="mt-2 text-xs text-muted-foreground">
            {paid ? "" : "This game is free to play. Buying a copy is optional. "}Check availability, edition and activation on eBay.
            {search.affiliate && " PlayBound may earn a commission from qualifying purchases."}
          </p>
        </div>
      )}
      {paid && !marketplaceOnly ? <p className="mt-4 text-xs text-muted-foreground">
        {disc ? "You need the original PC disc. PlayBound does not supply the base game." : "Buy this game from a store above."} Already own it? Use Add to Library and
        the PlayBound launcher will find it on your PC.
      </p> : null}
    </section>
  );
}
