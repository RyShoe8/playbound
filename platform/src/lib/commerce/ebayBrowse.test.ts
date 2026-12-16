import { afterEach, describe, expect, it, vi } from "vitest";
import { listingsFromBrowse, resetEbayTokenForTests, searchEbayBrowse } from "./ebayBrowse";

const usd = (value: string) => ({ value, currency: "USD" });
const ship = (value: string, shippingCostType = "FIXED") => [{ shippingCost: usd(value), shippingCostType }];

describe("listingsFromBrowse", () => {
  it("keeps the two cheapest physical PC copies, price plus shipping", () => {
    const listings = listingsFromBrowse(
      [
        { legacyItemId: "111111111", title: "StarCraft PC CD-ROM Blizzard 1998", price: usd("12.00"), shippingOptions: ship("4.50") },
        { itemId: "v1|222222222|0", title: "StarCraft Battle Chest PC Windows", price: usd("9.99"), shippingOptions: ship("0.00") },
        { legacyItemId: "333333333", title: "StarCraft PC Game Big Box", price: usd("40.00"), shippingOptions: ship("5.00") },
        { legacyItemId: "444444444", title: "StarCraft II PC", price: usd("1.00"), shippingOptions: ship("0.00") },
        { legacyItemId: "555555555", title: "StarCraft PC Steam key", price: usd("1.00"), shippingOptions: ship("0.00") },
        { legacyItemId: "666666666", title: "StarCraft PC CD-ROM", price: usd("2.00"), shippingOptions: ship("3.00", "CALCULATED") },
        { legacyItemId: "777777777", title: "StarCraft PlayStation", price: usd("2.00"), shippingOptions: ship("0.00") },
      ],
      "StarCraft"
    );
    expect(listings).toEqual([
      { id: "222222222", title: "StarCraft Battle Chest PC Windows", priceCents: 999, shippingCents: 0 },
      { id: "111111111", title: "StarCraft PC CD-ROM Blizzard 1998", priceCents: 1650, shippingCents: 450 },
    ]);
  });
});

describe("listingsFromBrowse on a Mac", () => {
  it("keeps Mac and hybrid releases and drops PC-only ones", () => {
    const items = [
      { legacyItemId: "111111111", title: "Myst Mac CD-ROM Broderbund", price: usd("8.00"), shippingOptions: ship("4.00") },
      { legacyItemId: "222222222", title: "Myst PC/Mac Hybrid CD", price: usd("6.00"), shippingOptions: ship("4.00") },
      { legacyItemId: "333333333", title: "Myst PC CD-ROM Windows 95", price: usd("2.00"), shippingOptions: ship("4.00") },
    ];
    expect(listingsFromBrowse(items, "Myst", "mac").map((l) => l.id)).toEqual(["222222222", "111111111"]);
    expect(listingsFromBrowse(items, "Myst", "pc").map((l) => l.id)).toEqual(["333333333", "222222222"]);
  });
});

describe("searchEbayBrowse", () => {
  afterEach(() => {
    resetEbayTokenForTests();
    vi.unstubAllEnvs();
  });

  it("gets an app token once and searches the US PC games category", async () => {
    vi.stubEnv("EBAY_CLIENT_ID", "app-id");
    vi.stubEnv("EBAY_CLIENT_SECRET", "cert-id");
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith("/identity/v1/oauth2/token")) {
        return new Response(JSON.stringify({ access_token: "tok", expires_in: 7200 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ itemSummaries: [{ legacyItemId: "123456789", title: "Thief Gold PC CD-ROM", price: usd("15.00"), shippingOptions: ship("0.00") }] }),
        { status: 200 }
      );
    }) as typeof fetch;

    expect(await searchEbayBrowse("Thief Gold", "pc", fetchImpl)).toHaveLength(1);
    await searchEbayBrowse("Thief Gold", "pc", fetchImpl);

    expect(calls.filter((c) => c.url.includes("oauth2/token"))).toHaveLength(1);
    const token = calls[0];
    expect((token.init?.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from("app-id:cert-id").toString("base64")}`);
    const search = new URL(calls[1].url);
    expect(search.pathname).toBe("/buy/browse/v1/item_summary/search");
    expect(search.searchParams.get("category_ids")).toBe("139973");
    expect(search.searchParams.get("filter")).toContain("buyingOptions:{FIXED_PRICE}");
    expect((calls[1].init?.headers as Record<string, string>).authorization).toBe("Bearer tok");
  });

  it("shares one failed credential exchange between platforms and retries on a later request", async () => {
    vi.stubEnv("EBAY_CLIENT_ID", "app-id");
    vi.stubEnv("EBAY_CLIENT_SECRET", "cert-id");
    const fetchImpl = vi.fn(async () => Response.json({ error: "invalid_client", error_description: "private" }, { status: 401 }));
    const replies = await Promise.allSettled([
      searchEbayBrowse("Example", "pc", fetchImpl),
      searchEbayBrowse("Example", "mac", fetchImpl),
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    for (const reply of replies) {
      expect(reply.status).toBe("rejected");
      if (reply.status === "rejected") {
        expect(reply.reason.message).toContain("invalid_client");
        expect(reply.reason.message).not.toContain("private");
      }
    }
    await expect(searchEbayBrowse("Example", "pc", fetchImpl)).rejects.toThrow(/HTTP 401/);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("throws on an error response so the caller logs it", async () => {
    vi.stubEnv("EBAY_CLIENT_ID", "app-id");
    vi.stubEnv("EBAY_CLIENT_SECRET", "cert-id");
    const fetchImpl = (async () => new Response("no", { status: 401 })) as unknown as typeof fetch;
    await expect(searchEbayBrowse("Thief Gold", "pc", fetchImpl)).rejects.toThrow(/HTTP 401/);
  });
});
