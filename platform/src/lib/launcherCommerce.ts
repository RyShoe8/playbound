/**
 * Compact access + purchase payloads for the Electron launcher.
 *
 * The launcher must not re-derive FREE vs VALUE or stamp affiliate/UTM itself.
 * Catalog entries get a tier and a card price; game detail gets ready-to-open
 * store URLs.
 */

import type { Game } from "@/lib/data/types";
import type { GameAccess, RetailOffer } from "@/lib/access/types";
import type { GameTier } from "@/lib/access/tierMap";
import { FREE_TIER } from "@/lib/access/tierMap";
import { gameRequiresPurchase } from "@/lib/access/resolver";
import { activeOffers, bestPurchase, cardSale, offerSale } from "@/lib/access/offers";
import { withStoreAffiliate, type StoreAffiliateMap } from "@/lib/access/storeUrls";
import { withOutboundUtm } from "@/lib/utm";
import { ebaySearchLink, type PhysicalCopy } from "@/lib/commerce/marketplaceSearch";

export type { StoreAffiliateMap };

export type LauncherAccessFields = {
  partyRequirements?: (string|null)[];
  priceSource?: 'ebay';
  accessTier: GameTier["tier"];
  fromPriceCents: number | null;
  /**
   * Present only while the card's price is a store sale: the store's usual
   * price and the percent off, for the strike-through and "−40%" badge.
   */
  saleListPriceCents?: number;
  salePercentOff?: number;
};

export type LauncherCommerceOffer = {
  retailer: string;
  url: string;
  priceCents: number;
  affiliate: boolean;
  /** Store's usual price and percent off, present only while on sale. */
  listPriceCents?: number;
  percentOff?: number;
};

export type LauncherCommerce = {
  requiresPurchase: boolean;
  fromPriceCents: number | null;
  regularPriceCents: number | null;
  qualifyingPriceCents: number | null;
  buy: LauncherCommerceOffer | null;
  sources: LauncherCommerceOffer[];
  /** PC releases on eBay; what Windows and Linux launchers show. */
  physicalCopies: PhysicalCopy[];
  /** Mac releases (and PC/Mac hybrids); what the macOS launcher shows. */
  physicalCopiesMac: PhysicalCopy[];
  ebaySearch?: Record<"pc" | "mac", ReturnType<typeof ebaySearchLink>>;
  requires: Array<{
    label: string;
    slug: string | null;
    currentPriceCents: number | null;
  }>;
};

export function accessFieldsForLauncher(
  tier: GameTier | undefined | null,
  access?: GameAccess | null
): LauncherAccessFields {
  const t = tier ?? FREE_TIER;
  const sale = access ? cardSale(access, t.fromPriceCents) : null;
  return {
    accessTier: t.tier,
    ...(t.requires?.length ? {partyRequirements:t.requires.map(r=>r.slug)} : {}),
    ...(t.priceSource ? {priceSource:t.priceSource} : {}),
    fromPriceCents: t.fromPriceCents,
    ...(sale ? { saleListPriceCents: sale.listPriceCents, salePercentOff: sale.percentOff } : {}),
  };
}

function purchaseHref(
  offer: RetailOffer,
  slug: string,
  affiliates: StoreAffiliateMap
): string {
  const stamp = affiliates[offer.retailer];
  const withUtm = withOutboundUtm(offer.url, {
    campaign: "game_get",
    content: slug,
    medium: "launcher",
  });
  return withStoreAffiliate(withUtm, {
    affiliate: Boolean(stamp),
    id: stamp?.id,
    param: stamp?.param,
    template: stamp?.template,
    gameSlug: slug,
  });
}

function toOffer(
  offer: RetailOffer,
  slug: string,
  affiliates: StoreAffiliateMap,
  access?: GameAccess
): LauncherCommerceOffer {
  const sale = offerSale(offer, access);
  return {
    retailer: offer.retailer,
    url: purchaseHref(offer, slug, affiliates),
    priceCents: offer.priceCents,
    affiliate: Boolean(affiliates[offer.retailer]),
    ...(sale ? { listPriceCents: sale.listPriceCents, percentOff: sale.percentOff } : {}),
  };
}

export function toLauncherCommerce(
  game: Pick<Game, "slug" | "access"> & Partial<Pick<Game, "title">>,
  tier: GameTier | undefined | null,
  affiliates: StoreAffiliateMap = {},
  physicalCopies: PhysicalCopy[] = [],
  physicalCopiesMac: PhysicalCopy[] = []
): LauncherCommerce {
  const t = tier ?? FREE_TIER;
  const access = game.access as GameAccess | undefined;
  const buy = bestPurchase(access);
  const sources = activeOffers(access)
    .slice()
    .sort((a, b) => a.priceCents - b.priceCents);
  return {
    requiresPurchase: gameRequiresPurchase(access),
    fromPriceCents: t.fromPriceCents,
    regularPriceCents: access?.regularPriceCents ?? null,
    qualifyingPriceCents: access?.qualifyingPriceCents ?? t.qualifyingPriceCents,
    buy: buy ? toOffer(buy, game.slug, affiliates, access) : null,
    sources: sources.map((offer) => toOffer(offer, game.slug, affiliates, access)),
    physicalCopies,
    physicalCopiesMac,
    ...(game.slug !== "firestorm" && game.title?.trim() && (!physicalCopies.length || !physicalCopiesMac.length) ? { ebaySearch: {
      pc: ebaySearchLink({ slug: game.slug, title: game.title }, "pc", affiliates, "launcher"),
      mac: ebaySearchLink({ slug: game.slug, title: game.title }, "mac", affiliates, "launcher"),
    } } : {}),
    requires: (t.requires || [])
      .filter((r) => r.slug && r.slug !== game.slug)
      .map((r) => ({
        label: r.label,
        slug: r.slug,
        currentPriceCents: r.currentPriceCents ?? r.qualifyingPriceCents,
      })),
  };
}
