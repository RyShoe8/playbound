import { describe, expect, it, vi } from "vitest";

vi.mock("./publicTier", () => ({ HOSTING_TIER_TAG: "tiers", loadPublicTier: async (key: string) => ({ tier: { key }, live: true }) }));
vi.mock("./packageLineup", () => ({ packageLineup: async ({ key }: { key: string }) =>
  key === "basic" ? [] : [{ gameSlug: "rental", title: "Rental", editions: ["coop"], hasBase: false },
    { gameSlug: "alpha", title: "Alpha", editions: [] }] }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => ["rimworld", "beta", "gamma", "solo"].map(slug => ({slug, title: slug, platforms: ["Windows"], launchMethods: ["install"], launcherInstall: { enabled: true, kind: "direct-zip" }, features: ["Singleplayer"]})) }));
vi.mock("@/lib/entitlements/pool", () => ({ getPlatformLimits: async () => ({ partyBoostEnabled: true, partyBoostSeats: 4 }) }));

const art = { from: "#000", to: "#111", icon: "Gamepad2" } as never;

describe("games PlayBound Connect puts online", () => {
  it("labels LAN-only and couch-only games, ignores the rest, sorts by title", async () => {
    const { onlineAddedGames } = await import("@/lib/dedicatedHosting/marketing");
    const games = [
      { slug: "zeta", title: "Zeta", art },
      { slug: "alpha", title: "Alpha", art },
      { slug: "other", title: "Other", art },
    ];
    const out = onlineAddedGames(games, ["zeta"], ["alpha"]);
    expect(out.map((g) => [g.slug, g.origin])).toEqual([["alpha", "couch"], ["zeta", "lan"]]);
  });

  it("only counts games that are in the published list it is given", async () => {
    const { onlineAddedGames } = await import("@/lib/dedicatedHosting/marketing");
    expect(onlineAddedGames([], ["zeta"], ["alpha"])).toEqual([]);
  });
});

vi.mock("@/lib/editions", () => ({
  isVirtualId: (id: string) => id === "virtual",
  listEditionsForGames: async () => new Map(["rimworld", "beta", "gamma", "solo"].map(slug => [slug, [{
    id: slug === "solo" ? "virtual" : slug,
    slug: "rimworld-together", name: "Co-op", features: ["Multiplayer"],
    visibility: slug === "beta" ? "hidden" : "public",
    status: slug === "gamma" ? "coming_soon" : "active",
  }]])),
}));

it("includes a playable edition without leaking hidden, future or synthetic editions", async () => {
  const { loadHostingMarketing } = await import("./marketing");
  const result = await loadHostingMarketing();
  expect(result.partyGames.map(g => g.slug)).toEqual(["rimworld"]);
  expect(result.partyGames.some(g => g.slug === "rental")).toBe(false);
  expect(result.partyGames[0].editions).toEqual(["Co-op"]);
  expect(result.partyGameCount).toBe(1);
  expect(result.boost).toEqual({enabled: true, seats: 4});
});
