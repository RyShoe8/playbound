import { ebayCampaignId, withStoreAffiliate, type StoreAffiliateMap } from "@/lib/access/storeUrls";
import { withOutboundUtm, type OutboundUtmMedium } from "@/lib/utm";

export type Listing = { id: string; title: string; priceCents: number; shippingCents: number };
export type PhysicalCopy = Listing & { url: string; affiliate: boolean };

function plain(html: string) {
  return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

const words = (s: string) => s.replace(/[™®]/g, "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

function matchesGame(title: string, target: string) {
  const parts = words(title);
  for (let i = 0; i < parts.length; i++) {
    let found = "";
    for (let j = i; j < parts.length && found.length < target.length; j++) {
      found += parts[j];
      // The seller may repeat a shortened title later ("StarCraft II ... Star Craft").
      // A later occurrence must not undo the first title's sequel marker.
      if (found === target) return !/^(?:[0-9]{1,3}|ii|iii|iv|v|vi|vii|viii|ix|x)$/.test(parts[j + 1] || "");
    }
  }
  return false;
}

/** Which physical release to look for: PC (Windows and Linux players) or Mac. */
export type CopyPlatform = "pc" | "mac";

const PLATFORM_WORDS: Record<CopyPlatform, RegExp> = {
  pc: /\b(pc|windows|dos|cd[- ]?rom)\b/i,
  mac: /\b(mac|macintosh|macos|os ?x)\b/i,
};

/**
 * A listing title that names this game, says it is for the platform, and is
 * not a key, a box or manual on its own, a console copy or a bundle. `target`
 * is the game title squashed by words().join(""). A "PC/Mac" hybrid disc
 * matches both.
 */
export function isPhysicalCopy(title: string, target: string, platform: CopyPlatform = "pc") {
  if (!target || !matchesGame(title, target)) return false;
  if (!PLATFORM_WORDS[platform].test(title)) return false;
  // Some standalone expansion discs omit the word "expansion" entirely.
  const normalized = words(title).join("");
  if (target === "starcraft" && /broodwar|wingsofliberty|heartoftheswarm|legacyofthevoid/.test(normalized)) return false;
  if (target === "rollercoastertycoon" && /corkscrewfollies|addedattractions|loopylandscapes|wackyworlds|timetwister/.test(normalized)) return false;
  if (/\b(expansion|add[ -]?on|requires (?:the )?(?:original|base) game)\b/i.test(title)) return false;
  return !/\b(key|code|digital|download|account|steam|guide|manual only|case only|box only|empty box|artwork only|strategy guide|construction set|level editor|bonus disc|making of|demo disc|no (disc|game|cd)|replacement|repro|poster|soundtrack|lot|choose|pick|xbox|playstation|ps[1-5]|nintendo|switch)\b/i.test(title);
}

export const isPhysicalPcCopy = (title: string, target: string) => isPhysicalCopy(title, target, "pc");

export const gameTarget = (game: string) => words(game).join("");

/** Buy It Now PC listings with an explicit US delivery cost. Never used for access tiers. */
export function parsePhysicalCopies(html: string, game: string): Listing[] {
  const target = words(game).join("");
  if (!target) return [];
  const items = new Map<string, Listing>();
  for (const chunk of html.split(/<li\b[^>]*\bclass=["']?s-card\b/i).slice(1)) {
    const card = chunk.split("</li>", 1)[0];
    const id = card.match(/\bdata-listingid=["']?(\d{9,15})\b/i)?.[1]
      || card.match(/ebay\.com\/itm\/(?:[^/"?]+\/)?(\d{9,15})\b/i)?.[1];
    const title = plain(card.match(/s-card__title[^>]*>([\s\S]*?)<\/div>/i)?.[1] || "");
    if (!id || !isPhysicalPcCopy(title, target)) continue;
    const text = plain(card.slice(card.indexOf("s-card__price")));
    const price = text.match(/>\s*\$([\d,]+(?:\.\d{2})?)\b/);
    const delivery = text.match(/(?:free|\+\s*\$([\d,]+(?:\.\d{2})?))\s+(?:shipping|delivery)\b/i);
    if (!price || !delivery || /\b(?:bids?|sold out|ended)\b|\bto\s*\$/i.test(text)) continue;
    const shippingCents = Math.round(Number((delivery[1] || "0").replace(/,/g, "")) * 100);
    const amount = Math.round(Number(price[1].replace(/,/g, "")) * 100);
    if (!(amount > 0) || !Number.isFinite(amount + shippingCents)) continue;
    items.set(id, { id, title, priceCents: amount + shippingCents, shippingCents });
  }
  return [...items.values()].sort((a,b) => a.priceCents - b.priceCents).slice(0, 2);
}

export function physicalCopyLink(
  slug: string, item: Listing, affiliates: StoreAffiliateMap = {},
  medium: OutboundUtmMedium = "website"
): PhysicalCopy {
  return { ...item, ...trackedEbayLink(new URL("https://www.ebay.com/itm/" + item.id), slug, affiliates, medium) };
}

export function ebaySearchLink(game: { slug: string; title: string }, platform: CopyPlatform,
  affiliates: StoreAffiliateMap = {}, medium: OutboundUtmMedium = "website") {
  const url = new URL("https://www.ebay.com/sch/i.html");
  url.searchParams.set("_nkw", game.title.replace(/[™®©]/g, "").trim() + (platform === "mac" ? " Mac game" : " PC game"));
  url.searchParams.set("_sacat", "139973");
  url.searchParams.set("LH_BIN", "1");
  return trackedEbayLink(url, game.slug, affiliates, medium);
}

function trackedEbayLink(url: URL, slug: string, affiliates: StoreAffiliateMap, medium: OutboundUtmMedium) {
  const stamp = affiliates.eBay;
  const affiliate = Boolean(stamp?.template?.trim() || ebayCampaignId(stamp?.id));
  if (affiliate) {
    // eBay's US EPN link format. The account's campaign comes from StoreProvider.
    url.searchParams.set("mkevt", "1");
    url.searchParams.set("mkcid", "1");
    url.searchParams.set("mkrid", "711-53200-19255-0");
    url.searchParams.set("toolid", "10001");
    url.searchParams.set("customid", `playbound-${medium}-${slug}`.slice(0, 256));
  }
  return {
    affiliate,
    url: withStoreAffiliate(withOutboundUtm(url.toString(), {
      campaign: "game_get", content: slug, medium,
    }), { ...stamp, param: stamp?.param || "campid", affiliate, gameSlug: slug }),
  };
}
