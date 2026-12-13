import { unstable_cache } from "next/cache";
import { parsePhysicalCopies, physicalCopyLink } from "./marketplaceSearch";
import type { StoreAffiliateMap } from "@/lib/access/storeUrls";

// Cache only the small result set. Campaigns and attribution vary by surface.
const inventory = unstable_cache(async (title: string) => {
  const url = new URL("https://www.ebay.com/sch/i.html");
  url.search = new URLSearchParams({
    _nkw: title + " PC game", _sacat: "139973", LH_BIN: "1", _sop: "15",
  }).toString();
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!response.ok) return [];
    return parsePhysicalCopies(await response.text(), title);
  } catch {
    // Optional inventory must not prevent loading game details.
    return [];
  }
}, ["ebay-physical-v1"], { revalidate: 900 });

export async function physicalCopies(game: { title: string; slug: string }, affiliates: StoreAffiliateMap = {}, medium: "launcher" | "website" = "website") {
  const items = await inventory(game.title);
  return items.map(item => physicalCopyLink(game.slug, item, affiliates, medium));
}
