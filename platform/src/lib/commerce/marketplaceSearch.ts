import { ebayCampaignId, withStoreAffiliate, type StoreAffiliateMap } from "@/lib/access/storeUrls";
import { withOutboundUtm, type OutboundUtmMedium } from "@/lib/utm";

export type MarketplaceSearch = {
  retailer: string;
  label: string;
  url: string;
  affiliate: boolean;
};

/** Search is not inventory: never use this link as a priced offer or eligibility input. */
export function ebayGameSearch(
  game: { slug: string; title?: string },
  affiliates: StoreAffiliateMap = {},
  medium: OutboundUtmMedium = "website"
): MarketplaceSearch {
  const url = new URL("https://www.ebay.com/sch/i.html");
  url.searchParams.set("_nkw", `${game.title?.trim() || game.slug.replace(/-/g, " ")} PC game`);
  const stamp = affiliates.eBay;
  const affiliate = Boolean(stamp?.template?.trim() || ebayCampaignId(stamp?.id));
  if (affiliate) {
    // eBay's US EPN link format. The account's campaign comes from StoreProvider.
    url.searchParams.set("mkevt", "1");
    url.searchParams.set("mkcid", "1");
    url.searchParams.set("mkrid", "711-53200-19255-0");
    url.searchParams.set("toolid", "10001");
    url.searchParams.set("customid", `playbound-${medium}-${game.slug}`.slice(0, 256));
  }
  return {
    retailer: "eBay",
    label: "Search eBay",
    affiliate,
    url: withStoreAffiliate(withOutboundUtm(url.toString(), {
      campaign: "game_get", content: game.slug, medium,
    }), { ...stamp, param: stamp?.param || "campid", affiliate, gameSlug: game.slug }),
  };
}
