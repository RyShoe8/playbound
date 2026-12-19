import { afterEach, describe, expect, it, vi } from "vitest";
import { gogSlugToQuery, gogTitleMatchesQuery, lookupStorePrice } from "./storePrices";
import {
  detectRetailer,
  parseFanaticalSlug,
  parseGogSlug,
  parseSteamAppId,
  retailerHasLivePrice,
  withStoreAffiliate,
} from "./storeUrls";

describe("Epic pricing", () => {
  const url = "https://store.epicgames.com/p/grand-theft-auto-v?lang=en-US";
  const offer = { title: "GTA V Enhanced", id: "enhanced", offerMappings: [{ pageType: "productHome", pageSlug: "grand-theft-auto-v" }] };
  const price = { currencyCode: "USD", discountPrice: 1499, originalPrice: 2999 };
  afterEach(() => vi.unstubAllGlobals());

  it("prefers the current product mapping over the old Premium listing", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ elements: [
        { id: "legacy", title: "Premium", productSlug: "grand-theft-auto-v" }, offer,
      ] }))
      .mockResolvedValueOnce(Response.json({ country: "US", offerId: "enhanced", price }));
    vi.stubGlobal("fetch", fetcher);
    expect(await lookupStorePrice(url)).toMatchObject({priceCents: 1499, listPriceCents: 2999});
    expect(fetcher.mock.calls[1][0]).toBe("https://api.egdata.app/offers/enhanced/price?country=US");
  });

  it("never uses a prefix match, expired listing or redemption code", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ elements: [
      { id: "dlc", title: "GTA DLC", productSlug: "grand-theft-auto-v-dlc" },
      { ...offer, expiryDate: "2020-01-01" }, { ...offer, isCodeRedemptionOnly: true },
    ] }));
    vi.stubGlobal("fetch", fetcher);
    await expect(lookupStorePrice(url)).rejects.toThrow(/exact Epic/);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    {country:"GB", offerId:"enhanced", price},
    {country:"US", offerId:"other", price},
    {country:"US", offerId:"enhanced", price:{...price, currencyCode:"CAD"}},
    {country:"US", offerId:"enhanced", price:{...price, discountPrice:0}},
  ])("rejects prices that cannot be saved as US paid offers", async response => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({elements:[offer]}))
      .mockResolvedValueOnce(Response.json(response)));
    await expect(lookupStorePrice(url)).rejects.toThrow(/USD|free/);
  });
});

describe("detectRetailer" , () => {
  it("maps storefront hosts", () => {
    expect(detectRetailer("https://store.steampowered.com/app/22330")).toBe("Steam");
    expect(
      detectRetailer("https://www.gog.com/en/game/the_elder_scrolls_iii_morrowind_goty_edition")
    ).toBe("GOG");
    expect(detectRetailer("https://store.epicgames.com/p/fortnite")).toBe("Epic Games Store");
    expect(detectRetailer("https://www.fanatical.com/en/game/foo")).toBe("Fanatical");
    expect(detectRetailer("https://www.humblebundle.com/store/foo")).toBe("Humble Bundle");
    expect(detectRetailer("https://bar.itch.io/foo")).toBe("itch.io");
    expect(detectRetailer("https://www.gamersgate.com/product/foo")).toBe("GamersGate");
    expect(detectRetailer("https://www.ebay.com/itm/123")).toBe("eBay");
    expect(detectRetailer("https://www.ebay.com/sch/i.html?_nkw=morrowind")).toBe("eBay");
    expect(detectRetailer("https://www.ebay.co.uk/itm/123")).toBe("eBay");
    expect(detectRetailer("https://www.vintagestory.at/store/category/1-game-account-game-servers/")).toBe("Vintage Story Store");
    expect(detectRetailer("https://example.com/x")).toBeNull();
  });
});

describe("retailerHasLivePrice", () => {
  it("is true for stores with a public price API", () => {
    expect(retailerHasLivePrice("Steam")).toBe(true);
    expect(retailerHasLivePrice("eBay")).toBe(false);
    expect(retailerHasLivePrice("Humble Bundle")).toBe(false);
  });
});

describe("withStoreAffiliate", () => {
  it("appends the param when the offer is affiliate", () => {
    expect(
      withStoreAffiliate("https://www.gog.com/game/morrowind", {
        affiliate: true,
        id: "playbound",
        param: "pp",
      })
    ).toBe("https://www.gog.com/game/morrowind?pp=playbound");
  });

  it("leaves a pasted affiliate URL and a non-affiliate offer alone", () => {
    const existing = "https://www.humblebundle.com/store/x?partner=other";
    expect(
      withStoreAffiliate(existing, { affiliate: true, id: "playbound", param: "partner" })
    ).toBe(existing);
    expect(
      withStoreAffiliate("https://www.gog.com/game/x", {
        affiliate: false,
        id: "playbound",
        param: "pp",
      })
    ).toBe("https://www.gog.com/game/x");
  });

  it("does nothing without an id or param or template", () => {
    expect(
      withStoreAffiliate("https://www.gog.com/game/x", { affiliate: true, id: "", param: "pp" })
    ).toBe("https://www.gog.com/game/x");
  });

  it("wraps product URLs using an affiliate template (e.g. Adtraction)", () => {
    const template =
      "https://track.adtraction.com/t/t?a=1578845460&as=2103608854&t=2&tk=1&url={url}";
    const dest = "https://www.gog.com/en/game/dead_space";
    const wrapped = withStoreAffiliate(dest, { affiliate: true, template });
    expect(wrapped).toBe(
      `https://track.adtraction.com/t/t?a=1578845460&as=2103608854&t=2&tk=1&url=${encodeURIComponent(dest)}`
    );
  });

  it("appends &url= when the template lacks a {url} placeholder", () => {
    const template =
      "https://track.adtraction.com/t/t?a=1578845460&as=2103608854&t=2&tk=1";
    const dest = "https://www.gog.com/en/game/dead_space";
    const wrapped = withStoreAffiliate(dest, { affiliate: true, template });
    expect(wrapped).toBe(
      `https://track.adtraction.com/t/t?a=1578845460&as=2103608854&t=2&tk=1&url=${encodeURIComponent(dest)}`
    );
  });

  it("does not double-wrap an existing tracking URL", () => {
    const template =
      "https://track.adtraction.com/t/t?a=1578845460&as=2103608854&t=2&tk=1&url={url}";
    const alreadyWrapped =
      "https://track.adtraction.com/t/t?a=1578845460&as=2103608854&t=2&tk=1&url=https%3A%2F%2Fwww.gog.com";
    expect(withStoreAffiliate(alreadyWrapped, { affiliate: true, template })).toBe(alreadyWrapped);
  });
});

describe("store URL parsers", () => {
  it("reads a Steam app id", () => {
    expect(parseSteamAppId("https://store.steampowered.com/app/22330/Morrowind/")).toBe("22330");
    expect(parseSteamAppId("https://www.gog.com/game/x")).toBeNull();
  });

  it("reads a GOG slug", () => {
    expect(
      parseGogSlug("https://www.gog.com/en/game/the_elder_scrolls_iii_morrowind_goty_edition")
    ).toBe("the_elder_scrolls_iii_morrowind_goty_edition");
    expect(parseGogSlug("https://www.gog.com/game/morrowind")).toBe("morrowind");
  });

  it("reads a Fanatical slug", () => {
    expect(parseFanaticalSlug("https://www.fanatical.com/en/game/some-title")).toBe("some-title");
  });
});

describe("gogSlugToQuery", () => {
  /*
   * GOG's `like:` is a fuzzy search over titles, not a slug lookup. Sending the
   * raw slug for Ground Control 2 matched on the bare "2" and returned 732
   * products — Resident Evil 2, Metro 2033, Street Fighter Alpha 2 — with the
   * real game outside the returned page, so the exact-slug check downstream
   * could never succeed and a perfectly valid URL reported "no listing
   * matching that URL". As words the same search returns exactly one product.
   */
  it("turns a slug into the words GOG actually searches on", () => {
    expect(gogSlugToQuery("ground_control_2_operation_exodus")).toBe(
      "ground control 2 operation exodus"
    );
    expect(gogSlugToQuery("the_elder_scrolls_iii_morrowind_goty_edition")).toBe(
      "the elder scrolls iii morrowind goty edition"
    );
  });

  it("handles hyphenated and mixed separators", () => {
    expect(gogSlugToQuery("some-game_name")).toBe("some game name");
    expect(gogSlugToQuery("a__b--c")).toBe("a b c");
  });

  it("leaves a single-word slug alone and tolerates empty input", () => {
    expect(gogSlugToQuery("morrowind")).toBe("morrowind");
    expect(gogSlugToQuery("")).toBe("");
  });
});

describe("gogTitleMatchesQuery", () => {
  /*
   * Guards the single-result fallback. GOG's store URL slug is not always its
   * catalog slug — /game/thief_gold is served by the product whose catalog
   * slug and storeLink both say "thief_bundle" — so nothing in the response
   * matches the URL and the title is the only signal left.
   */
  it("matches a title through trademark symbols and punctuation", () => {
    expect(gogTitleMatchesQuery("Thief™ Gold", "thief gold")).toBe(true);
    /*
     * "S.T.A.L.K.E.R." normalises to single letters, so the acronym itself
     * never matches — but the rest of the title carries it past the threshold,
     * which is the behaviour we want: a heavily punctuated title should still
     * resolve rather than falling back to an error.
     */
    expect(
      gogTitleMatchesQuery("S.T.A.L.K.E.R.: Shadow of Chornobyl", "stalker shadow of chornobyl")
    ).toBe(true);
  });

  it("requires both words of a two-word query", () => {
    // One of two is 0.5, under the threshold — a lone half-match is not enough
    // to accept a product the URL never named.
    expect(gogTitleMatchesQuery("Thief II: The Metal Age", "thief gold")).toBe(false);
    expect(gogTitleMatchesQuery("Gold Rush", "thief gold")).toBe(false);
  });

  it("tolerates extra words in the store's title", () => {
    expect(
      gogTitleMatchesQuery("Ground Control 2: Operation Exodus Special Edition", "ground control 2 operation exodus")
    ).toBe(true);
  });

  it("rejects an unrelated product", () => {
    expect(gogTitleMatchesQuery("Resident Evil 2", "thief gold")).toBe(false);
    expect(gogTitleMatchesQuery("", "thief gold")).toBe(false);
    expect(gogTitleMatchesQuery("Thief Gold", "")).toBe(false);
  });
});

describe("Steam bundle offers", () => {
  afterEach(() => vi.unstubAllGlobals());
  const bundle = "https://store.steampowered.com/bundle/39394/";
  const app = "https://store.steampowered.com/app/2732960/";
  const option = {
    bundleid: 39394, final_price_in_cents: "696", formatted_final_price: "$6.96",
    price_before_bundle_discount: "1988",
  };
  const item = {
    id: 39394, item_type: 2, success: 1, visible: true,
    included_appids: [2732960], best_purchase_option: option,
  };
  const reply = (row: unknown) => Response.json({ response: { store_items: [row] } });
  const details = (data: object) => Response.json({ "2732960": { success: true, data } });

  it("keeps bundle IDs out of app batches and does not invent a sale from component totals", async () => {
    const fetcher = vi.fn().mockResolvedValue(reply(item));
    vi.stubGlobal("fetch", fetcher);
    expect(parseSteamAppId(bundle)).toBeNull();
    expect(await lookupStorePrice(bundle + "Collection/?utm_source=pb", "2732960")).toEqual({
      retailer: "Steam", url: bundle, priceCents: 696, listPriceCents: 696,
    });
    const url = new URL(fetcher.mock.calls[0][0]);
    expect(url.hostname).toBe("api.steampowered.com");
    expect(JSON.parse(url.searchParams.get("input_json")!)).toMatchObject({
      ids: [{ bundleid: 39394 }], context: { country_code: "US" },
    });
  });

  it("resolves a bundle-only paid app and checks its membership before returning the purchase link", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(details({ is_free: false }))
      .mockResolvedValueOnce(reply({ ...item, id: 2732960, item_type: 0 }))
      .mockResolvedValueOnce(reply({ ...item, best_purchase_option: { ...option, original_price_in_cents: "899" } }));
    vi.stubGlobal("fetch", fetcher);
    expect(await lookupStorePrice(app, "2732960")).toMatchObject({
      url: bundle, priceCents: 696, listPriceCents: 899,
    });
  });

  it.each([
    { ...item, included_appids: [2453660] },
    { ...item, id: 42 },
    { ...item, visible: false },
    { ...item, best_purchase_option: { ...option, bundleid: 42 } },
    { ...item, best_purchase_option: { ...option, formatted_final_price: "€6.96" } },
    { ...item, best_purchase_option: { ...option, final_price_in_cents: "0" } },
    { ...item, best_purchase_option: { ...option, final_price_in_cents: "696bad" } },
  ])("rejects unavailable, mismatched and malformed offers %#", async row => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(row)));
    await expect(lookupStorePrice(bundle, "2732960")).rejects.toThrow(/Steam/);
  });

  it("leaves standalone offers and free games alone", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(details({ is_free: false, price_overview: { final: 399, initial: 599 } }))
      .mockResolvedValueOnce(details({ is_free: true }));
    vi.stubGlobal("fetch", fetcher);
    expect(await lookupStorePrice(app)).toMatchObject({ priceCents: 399, listPriceCents: 599 });
    await expect(lookupStorePrice(app)).rejects.toThrow(/free/);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
