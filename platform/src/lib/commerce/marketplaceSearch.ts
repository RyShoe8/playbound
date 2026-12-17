import { ebayCampaignId, withStoreAffiliate, type StoreAffiliateMap } from "@/lib/access/storeUrls";
import { withOutboundUtm, type OutboundUtmMedium } from "@/lib/utm";

export type Listing = { id: string; title: string; priceCents: number; shippingCents: number };
export type PhysicalCopy = Listing & { url: string; affiliate: boolean };

function plain(html: string) {
  return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

const words = (s: string) => s.replace(/[™®]/g, "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

// Seller names must identify the same release. Catalog search aliases also
// include engines and related games, so they are not purchase equivalents.
const sellerNames: Record<string, string[]> = {
  battlefield1942anthology: ["Battlefield 1942 World War II Anthology", "Battlefield 1942 WWII Anthology", "Battlefield 1942 WW2 Anthology"],
  starwarsjediknightii: ["Jedi Knight II Jedi Outcast", "Star Wars Jedi Outcast", "Jedi Outcast"],
  starwarsknightsoftheoldrepublic: ["Knights of the Old Republic", "Star Wars KOTOR"],
  starwarsknightsoftheoldrepubliciithesithlords: ["Knights of the Old Republic II", "Star Wars KOTOR II", "KOTOR II The Sith Lords"],
  theelderscrollsiiimorrowind: ["Morrowind", "TES III Morrowind"],
  theelderscrollsiidaggerfall: ["Daggerfall", "TES II Daggerfall"],
  theelderscrollsarena: ["Elder Scrolls Arena", "TES Arena"],
  heroesofmightandmagiciiicomplete: ["Heroes of Might Magic III Complete", "HOMM III Complete"],
  medalofhonoralliedassaultwarchest: ["MOHAA War Chest", "Medal of Honor Allied Assault War Chest"],
  thief2themetalage: ["Thief II", "Thief The Metal Age"],
  deusexgotyedition: ["Deus Ex GOTY", "Deus Ex Game of the Year"],
  groundcontrol2operationexodus: ["Ground Control II"],
  starwarsgalacticbattlegroundssaga: ["Galactic Battlegrounds Saga"],
  tombraider123: ["Tomb Raider I II III", "Tomb Raider 1 2 and 3"],
  finalfantasyxi: ["Final Fantasy XI Online", "FFXI Online"],
  tomclancysrainbowsixsiege: ["Rainbow Six Siege"],
  thelordoftheringsonline: ["Lord of the Rings Online"],
  starwarsknightsoftheoldrepublic2thesithlords: ["Knights of the Old Republic II", "Star Wars KOTOR II"],
  theelderscrolls3morrowind: ["Morrowind", "TES III Morrowind"],
  theelderscrolls2daggerfall: ["Daggerfall", "TES II Daggerfall"],
  simcity4deluxeedition: ["SimCity 4 Deluxe"],
  disciples2gold: ["Disciples II Gold Edition"],
  systemshock2: ["System Shock II"],
  starcraft: ["Star Craft"],
  rollercoastertycoon: ["Roller Coaster Tycoon"],
};

const roman = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv", "xvi"];
function normalizedWords(text: string) {
  return words(text.replace(/&/g, " and ").replace(/\bgame\s+of\s+the\s+year\b/gi, "GOTY"))
    .map(w => roman.indexOf(w) >= 2 && w !== "x" ? String(roman.indexOf(w)) : w);
}


export function marketplaceNames(game: string) {
  const title = game.replace(/[™®©]/g, "").trim();
  const alt = title.replace(/\b(?:[2-9]|1[0-6]|ii|iii|iv|v|vi|vii|viii|ix|xi|xii|xiii|xiv|xv|xvi)\b/gi,
    n => /^\d+$/.test(n) ? roman[Number(n)].toUpperCase() : String(roman.indexOf(n.toLowerCase())));
  const key = words(game).join("");
  const variants = Object.hasOwn(sellerNames, key) ? sellerNames[key] : [];
  return [...new Set([title, ...variants, alt, title.replace(/&/g, "and")])];
}

// Prepare once per search rather than once per eBay result.
export const gameTarget = (game: string) => [...new Set(marketplaceNames(game).map(n => normalizedWords(n).join("")).filter(Boolean))];

function matchesGame(parts: string[], target: string) {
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
 * not a key, a box or manual on its own, a console copy or a bundle. The targets identify the same physical release. A "PC/Mac" hybrid disc
 * matches both.
 */
export function isPhysicalCopy(title: string, targets: string[], platform: CopyPlatform = "pc") {
  const parts = normalizedWords(title);
  if (!targets.some(target => matchesGame(parts, target))) return false;
  const target = targets[0];
  if (/\b(?:disc|disk|cd)\s*(?:#?\d+|one|two|three|four)\s+only\b|\bmissing\s+(?:disc|disk|cd)\b/i.test(title)) return false;
  if (!PLATFORM_WORDS[platform].test(title)) return false;
  // Some standalone expansion discs omit the word "expansion" entirely.
  const normalized = parts.join("");
  if (target === "leagueoflegends" && normalized.includes("wildrift")) return false;
  if (target === "warframe" && parts.includes("mobile")) return false;
  if (target === "theelderscrolls3morrowind" && /bloodmoon|tribunal/.test(normalized) && !parts.includes("goty")) return false;
  if (target === "starwarsknightsoftheoldrepublic" && normalized.includes("sithlords")) return false;
  if (target === "starcraft" && /broodwar|wingsofliberty|heartoftheswarm|legacyofthevoid/.test(normalized)) return false;
  if (target === "rollercoastertycoon" && /corkscrewfollies|addedattractions|loopylandscapes|wackyworlds|timetwister/.test(normalized)) return false;
  if (/\b(expansion|add[ -]?on|requires (?:the )?(?:original|base) game)\b/i.test(title)) return false;
  return !/\b(key|code|digital|download|account|steam|guide|manual only|case only|box only|empty box|artwork only|strategy guide|construction set|level editor|bonus disc|making of|demo disc|no (disc|game|cd)|replacement|repro|poster|soundtrack|lot|choose|pick|xbox|playstation|ps[1-5]|nintendo|switch)\b/i.test(title);
}

export const isPhysicalPcCopy = (title: string, targets: string[]) => isPhysicalCopy(title, targets, "pc");

/** Buy It Now PC listings with an explicit US delivery cost. Never used for access tiers. */
export function parsePhysicalCopies(html: string, game: string): Listing[] {
  const target = gameTarget(game);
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
  url.searchParams.set("_nkw", marketplaceNames(game.title)[0] + (platform === "mac" ? " Mac game" : " PC game"));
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
