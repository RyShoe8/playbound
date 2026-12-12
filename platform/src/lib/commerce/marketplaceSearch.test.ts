import { describe, expect, it } from "vitest";
import { ebayGameSearch } from "./marketplaceSearch";
import { toLauncherCommerce } from "@/lib/launcherCommerce";
import { FREE_ACCESS } from "@/lib/access/types";

const game = { slug: "test-game", title: "King's Quest & Friends + II", access: FREE_ACCESS };

describe("eBay marketplace search", () => {
  it("extracts the account from a full affiliate link with blank template and query param", () => {
    const search = ebayGameSearch(game, { eBay: {
      id: "https://www.ebay.com/itm/123?campid=5331234567&mkcid=1", param: "", template: "",
    } });
    const url = new URL(search.url);
    expect(url.searchParams.get("campid")).toBe("5331234567");
    expect(url.searchParams.get("_nkw")).toBe(`${game.title} PC game`);
    expect(search.affiliate).toBe(true);
  });

  it("does not put an unresolved shortened link into campid", () => {
    const search = ebayGameSearch(game, { eBay: { id: "https://ebay.us/example" } });
    expect(search.affiliate).toBe(false);
    expect(new URL(search.url).searchParams.has("campid")).toBe(false);
  });
  it("encodes the title and uses the configured campaign with required EPN fields", () => {
    const search = ebayGameSearch(game, { eBay: { id: "test-campaign", param: "campid" } });
    const url = new URL(search.url);
    expect(url.hostname).toBe("www.ebay.com");
    expect(url.searchParams.get("_nkw")).toBe(`${game.title} PC game`);
    expect(url.searchParams.get("campid")).toBe("test-campaign");
    expect(url.searchParams.get("mkevt")).toBe("1");
    expect(url.searchParams.get("mkcid")).toBe("1");
    expect(url.searchParams.get("mkrid")).toBe("711-53200-19255-0");
    expect(url.searchParams.get("toolid")).toBe("10001");
    expect(url.searchParams.get("customid")).toBe("playbound-website-test-game");
    expect(search.affiliate).toBe(true);
  });

  it("does not invent an account or claim affiliation when configuration is absent", () => {
    const search = ebayGameSearch(game);
    expect(search.affiliate).toBe(false);
    expect(new URL(search.url).searchParams.has("campid")).toBe(false);
  });

  it("uses the saved tracking template and keeps the search destination", () => {
    const search = ebayGameSearch(game, { eBay: {
      template: "https://rover.ebay.com/rover/1/711-53200-19255-0/1?campid=test-account&mpre={url}",
    } }, "launcher");
    const outer = new URL(search.url);
    expect(outer.searchParams.get("campid")).toBe("test-account");
    const target = new URL(outer.searchParams.get("mpre")!);
    expect(target.searchParams.get("_nkw")).toBe(`${game.title} PC game`);
    expect(target.searchParams.get("utm_medium")).toBe("launcher");
  });

  it("adds search for free games without changing purchase requirements, offers, or prices", () => {
    const commerce = toLauncherCommerce(game, null, { eBay: { id: "test-account" } });
    expect(commerce.requiresPurchase).toBe(false);
    expect(commerce.buy).toBeNull();
    expect(commerce.sources).toEqual([]);
    expect(commerce.fromPriceCents).toBeNull();
    expect(commerce.marketplaceSearches).toHaveLength(1);
    expect(commerce.marketplaceSearches[0]).not.toHaveProperty("priceCents");
    expect(new URL(commerce.marketplaceSearches[0].url).searchParams.get("campid")).toBe("test-account");
  });
});
