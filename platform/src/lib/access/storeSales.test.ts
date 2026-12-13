import { describe, expect, it } from "vitest";
import { cardSale, offerFromUnknown, offerSale } from "./offers";
import { lookupSteamPricesBatch } from "./storePrices";
import type { GameAccess, RetailOffer } from "./types";

const offer = (extra: Partial<RetailOffer> = {}): RetailOffer => ({
  retailer: "Steam",
  url: "https://store.steampowered.com/app/1",
  priceCents: 1199,
  affiliate: false,
  lastCheckedAt: null,
  isActive: true,
  matchSource: "manual",
  ...extra,
});

const access = (regular: number | null): GameAccess =>
  ({
    priceType: "PAID",
    regularPriceCents: regular,
    currentPriceCents: null,
    qualifyingPriceCents: null,
    currency: "USD",
    purchaseRequired: true,
  }) as GameAccess;

describe("offerSale", () => {
  it("reports a sale from the store's own list price", () => {
    expect(offerSale(offer({ priceCents: 1199, listPriceCents: 1999 }))).toEqual({
      listPriceCents: 1999,
      percentOff: 40,
    });
  });

  it("is null at full price", () => {
    expect(offerSale(offer({ priceCents: 1999, listPriceCents: 1999 }))).toBeNull();
    expect(offerSale(offer({ priceCents: 1999 }))).toBeNull();
  });

  it("does not invent a live store's sale from the game-wide regular price", () => {
    expect(offerSale(offer({ priceCents: 1499 }), access(1999))).toBeNull();
  });

  it("falls back to regular price for stores without live pricing", () => {
    expect(
      offerSale(offer({ retailer: "Humble Bundle", url: "https://www.humblebundle.com/store/x", priceCents: 1000 }), access(2000))
    ).toEqual({ listPriceCents: 2000, percentOff: 50 });
  });
});

describe("offerFromUnknown listPriceCents", () => {
  it("keeps a stored list price", () => {
    const parsed = offerFromUnknown({
      retailer: "Steam",
      url: "https://store.steampowered.com/app/1",
      priceCents: 500,
      listPriceCents: 1000,
    });
    expect(parsed?.listPriceCents).toBe(1000);
  });
  it("treats a missing one as null", () => {
    const parsed = offerFromUnknown({ retailer: "Steam", url: "https://store.steampowered.com/app/1", priceCents: 500 });
    expect(parsed?.listPriceCents).toBeNull();
  });
});

describe("lookupSteamPricesBatch", () => {
  it("prices many apps in one request and skips the unpriceable", async () => {
    const urls: string[] = [];
    const fetcher = (async (url: string) => {
      urls.push(url);
      return new Response(
        JSON.stringify({
          "10": { success: true, data: { price_overview: { currency: "USD", initial: 1999, final: 1199 } } },
          "20": { success: true, data: [] },
          "30": { success: false },
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;
    const prices = await lookupSteamPricesBatch(["10", "20", "30", "10"], fetcher);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("appids=10,20,30");
    expect(urls[0]).toContain("filters=price_overview");
    expect(prices.get("10")).toEqual({ priceCents: 1199, listPriceCents: 1999 });
    expect(prices.has("20")).toBe(false);
    expect(prices.has("30")).toBe(false);
  });

  it("survives a failed chunk", async () => {
    const fetcher = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const prices = await lookupSteamPricesBatch(["1"], fetcher);
    expect(prices.size).toBe(0);
  });
});

describe("cardSale", () => {
  const withOffer = (o: Partial<RetailOffer>) => ({ ...access(null), offers: [offer(o)] }) as GameAccess;
  it("shows when the card price is this game's own sale offer", () => {
    expect(cardSale(withOffer({ priceCents: 1199, listPriceCents: 1999 }), 1199)?.percentOff).toBe(40);
  });
  it("hides when the card shows a different (dependency) price", () => {
    expect(cardSale(withOffer({ priceCents: 1199, listPriceCents: 1999 }), 499)).toBeNull();
  });
});
