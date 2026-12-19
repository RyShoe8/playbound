import { unstable_cache } from "next/cache";
import { parsePhysicalCopies, physicalCopyLink, type CopyPlatform } from "./marketplaceSearch";
import type { StoreAffiliateMap } from "@/lib/access/storeUrls";
import { ebayBrowseConfigured, searchEbayBrowse } from "./ebayBrowse";

// Live game pages (StarCraft, for one) came back with no copies at all. eBay
// tends to serve a bot check to fetches that do not look like a browser, so
// ask the way one would; the warnings below show if it still refuses.
const EBAY_HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9",
};

// Cache only the small result set. Campaigns and attribution vary by surface.
// Failures are cached too (as an empty list): the game page waits on this
// lookup, so a struggling eBay must not slow every view. They are logged so a
// blocked or changed eBay page shows up in the runtime logs.
const inventory = unstable_cache(async (title: string, platform: CopyPlatform) => {
  if (ebayBrowseConfigured()) {
    try {
      return await searchEbayBrowse(title, platform);
    } catch (err) {
      console.warn(`[physical-copies] eBay Browse API for "${title}" failed:`, err instanceof Error ? err.message : err);
      return [];
    }
  }
  // Without EBAY_CLIENT_ID / EBAY_CLIENT_SECRET, fall back to the search page
  // (eBay currently answers Vercel with 403, so expect the warning below).
  // The page parser only knows PC listings.
  if (platform !== "pc") return [];
  const url = new URL("https://www.ebay.com/sch/i.html");
  url.search = new URLSearchParams({
    _nkw: title + " PC game", _sacat: "139973", LH_BIN: "1", _sop: "15",
  }).toString();
  try {
    const response = await fetch(url, { cache: "no-store", headers: EBAY_HEADERS, signal: AbortSignal.timeout(3000) });
    if (!response.ok) {
      console.warn(`[physical-copies] eBay search for "${title}" returned HTTP ${response.status}`);
      return [];
    }
    const html = await response.text();
    if (!/\bs-card\b/.test(html)) {
      console.warn(`[physical-copies] eBay search for "${title}" had no result cards (bot check or markup change)`);
    }
    return parsePhysicalCopies(html, title);
  } catch (err) {
    // Optional inventory must not prevent loading game details.
    console.warn(`[physical-copies] eBay search for "${title}" failed:`, err instanceof Error ? err.message : err);
    return [];
  }
}, ["ebay-physical-v6"], { revalidate: 900 });

type Medium = "launcher" | "website";

export async function physicalCopies(
  game: { title: string; slug: string },
  affiliates: StoreAffiliateMap = {},
  medium: Medium = "website",
  platform: CopyPlatform = "pc"
) {
  // The boxed Firestorm expansion belongs to Tiberian Sun, not Totem Arts.
  if (game.slug === "firestorm") return [];
  const items = await inventory(game.title, platform);
  return items.map(item => physicalCopyLink(game.slug, item, affiliates, medium));
}

/**
 * PC and Mac copies side by side, so the page can follow the player's
 * platform: Mac players see Mac releases, Windows and Linux players see PC.
 */
export async function physicalCopiesByPlatform(
  game: { title: string; slug: string },
  affiliates: StoreAffiliateMap = {},
  medium: Medium = "website"
) {
  const [pc, mac] = await Promise.all([
    physicalCopies(game, affiliates, medium, "pc"),
    physicalCopies(game, affiliates, medium, "mac"),
  ]);
  return { pc, mac };
}
