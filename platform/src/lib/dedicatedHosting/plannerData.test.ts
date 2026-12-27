import { beforeEach, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  offers: vi.fn(),
  revision: "",
  games: vi.fn(),
  editions: vi.fn(),
  profiles: vi.fn(),
}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { find: f.games } }));
vi.mock("@/lib/models/Edition", () => ({ default: { find: f.editions } }));
vi.mock("@/lib/models/CommunityServerProfile", () => ({
  default: { find: f.profiles },
}));
vi.mock("./tier", () => ({ HOSTING_TIER_KEYS: ["basic"] }));
vi.mock("./servers", () => ({ offeredGames: f.offers }));
vi.mock("./publicTier", () => ({
  HOSTING_TIER_TAG: "tier",
  loadPublicTier: async () => ({
    live: true,
    tier: {
      key: "basic",
      arenaRevision: f.revision,
      maxSlotsSold: 32,
      salesEnabled: true,
      games: [],
      regions: [{ salesEnabled: true, key: "central", label: "Central" }],
      packages: [
        { slots: 8, priceCents: 1299, stripePriceId: "price", currency: "usd" },
        { slots: 16, currency: "usd", priceCents: 2299 },
      ],
    },
  }),
}));
import { plannerData } from "./plannerData";
function query(rows: unknown[]) {
  return { select: () => ({ lean: async () => rows }) };
}
beforeEach(() => {
  f.revision = "";
  f.games.mockReturnValue(
    query(
      [
        "openra",
        "openarena",
        "quake-ii-enhanced",
        "cs2",
        "re-volt-rvgl",
        "freedoom",
        "morrowind",
        "0ad",
      ].map((slug) => ({
        slug,
        title: slug,
        status: slug === "0ad" ? "testing" : "published",
      })),
    ),
  );
  f.editions.mockReturnValue(
    query([
      { slug: "soundtrack", gameSlug: "re-volt-rvgl", status: "active", visibility: "public",
        name: "Soundtrack", features: ["Dedicated Servers"] },
      {
        slug: "original",
        gameSlug: "quake-ii-enhanced",
        status: "active",
        visibility: "public",
        name: "Original",
        features: ["Dedicated Servers"],
      },
    ]),
  );
  f.profiles.mockReturnValue(
    query([
      {
        key: "openarena:base",
        gameSlug: "openarena",
        verification: "verified",
        envelope: {
          cpuCores: 0.5,
          ramBytes: 2 ** 30,
          measuredThroughPlayers: 6,
        },
        sampleCount: 10,
        lastSampleAt: new Date(),
      },
    ]),
  );
  f.offers.mockResolvedValue(
    [
      "openarena:base",
      "openra:missing",
      "cs2:base",
      "re-volt-rvgl:base",
      "0ad:base",
    ].map((profileKey) => ({
      profileKey,
      gameSlug: profileKey.split(":")[0],
      editionSlug: profileKey.endsWith(":base") ? null : "missing",
      capEnforced: true,
      sizes: [2, 3, 4],
    })),
  );
});
it("keeps measured public games, excludes aliases, hidden editions and testing titles, and honors edition-only hosting", async () => {
  const result = await plannerData();
  expect(result.online).toBe(true);
  expect(result.games.map((g) => g.key).sort()).toEqual([
    "openarena:base",
    "openra:base",
    "quake-ii-enhanced:original",
  ]);
  expect(
    result.games.find((g) => g.slug === "openarena")?.sample,
  ).toMatchObject({ ram: 1, players: 6 });
  expect(result.plans[0].packages).toEqual([{ slots: 8, price: 1299 }]);
  expect(Object.keys(result.plans[0].sizes)).toEqual(["openarena:base"]);
});
it("keeps incomplete live baselines out of the planner", async () => {
  f.profiles.mockReturnValue(query([{
    key: "openarena:base", gameSlug: "openarena", verification: "verified",
    sampleCount: 2, lastSampleAt: new Date(),
    envelope: { cpuCores: 1, ramBytes: 2 ** 30, measuredThroughPlayers: 0 },
  }]));
  const game = (await plannerData()).games.find(g => g.key === "openarena:base");
  expect(game).toBeDefined();
  expect(game?.sample).toBeUndefined();
});

it("does not sell a blocked profile without an explicit rental offer", async () => {
  f.offers.mockResolvedValue([]);
  f.profiles.mockReturnValue(
    query([
      { key: "openarena:base", gameSlug: "openarena", verification: "blocked" },
    ]),
  );
  expect((await plannerData()).games.some((g) => g.slug === "openarena")).toBe(
    false,
  );
});

it("includes published private-host editions without creating an Arena offer", async () => {
  f.editions.mockReturnValue(
    query([
      {
        slug: "original",
        gameSlug: "quake-ii-enhanced",
        status: "active",
        visibility: "public",
        name: "Original",
        features: [],
      },
    ]),
  );
  const result = await plannerData();
  expect(result.games.map((g) => g.key)).toContain(
    "quake-ii-enhanced:original",
  );
  expect(result.games.map((g) => g.key)).not.toContain(
    "quake-ii-enhanced:base",
  );
  expect(result.plans[0].sizes).not.toHaveProperty(
    "quake-ii-enhanced:original",
  );
});

it.each(["", "active"])(
  "keeps Arena offers independent of rotation without leaking hidden entries (revision %s)",
  async (revision) => {
    f.revision = revision;
    f.profiles.mockReturnValue(
      query([
        {
          key: "openarena:base",
          gameSlug: "openarena",
          verification: "blocked",
        },
      ]),
    );
    f.offers.mockResolvedValue(
      (await f.offers()).filter((o: { profileKey: string }) =>
        ["openarena:base", "openra:missing", "0ad:base"].includes(o.profileKey),
      ),
    );
    const result = await plannerData();
    expect(Object.keys(result.plans[0].sizes)).toEqual(["openarena:base"]);
    expect(f.offers).toHaveBeenCalledWith(expect.anything(), "central", 16);
  },
);
