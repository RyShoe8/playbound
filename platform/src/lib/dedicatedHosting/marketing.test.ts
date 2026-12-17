import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: () => {} }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => [] }));
vi.mock("@/lib/entitlements/pool", () => ({ getPlatformLimits: async () => null }));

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
