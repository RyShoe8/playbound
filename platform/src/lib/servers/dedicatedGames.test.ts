import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ default: vi.fn(), onDbConnected: vi.fn() }));
import { DEDICATED_ONLY_GAMES, HOSTABLE_GAMES, HOSTABLE_SLUG_ALIASES } from "@/lib/gameHost/catalog";
import { isNonDedicatedCatalogGame } from "@/lib/gameHost/nonDedicatedCatalog";
import { rentalProfileAllowed } from "@/lib/dedicatedHosting/pendingGames";
import { rotationFromIndex } from "@/lib/communityHosting/rotationCatalog";
import { setCatalogIntegrations } from "@/lib/integrations/overlay";
import { dedicatedServerSlugs } from "./dedicatedGames";
import { listServerBrowserSlugs } from "./browserGames";

const game = (slug: string, extra = {}) => ({ slug, title: slug, status: "published", ...extra });
const edition = (gameSlug: string, slug: string, extra = {}) =>
  ({ gameSlug, slug, name: slug, status: "active", visibility: "public", features: [], ...extra });
const has = (g: ReturnType<typeof game>, editions: ReturnType<typeof edition>[] = []) =>
  dedicatedServerSlugs([g], editions, []).has(g.slug);

describe("dedicatedServerSlugs", () => {
  it("lists every game PlayBound can host, not just ones with a public master", () => {
    // These recipes belong to an edition of another catalog game.
    const editionOnly = new Set(["re-volt-rvgl", "deus-ex-goty-edition", "rimworld-together", "open-fortress", "battlefield-1943-reborn", "quake-ii-original"]);
    const slugs = [...Object.keys(HOSTABLE_GAMES), ...Object.keys(DEDICATED_ONLY_GAMES)]
      .filter((s) => !HOSTABLE_SLUG_ALIASES[s] && !editionOnly.has(s) && !isNonDedicatedCatalogGame(s) && !s.startsWith("minecraft"));
    const found = dedicatedServerSlugs(slugs.map((s) => game(s)), [], []);
    expect(slugs.filter((s) => !found.has(s))).toEqual([]);
    for (const s of ["assaultcube", "factorio", "terraria"]) expect(found.has(s)).toBe(true);
  });

  it("lets players browse MWLL without enabling rentals or community rotation", () => {
    const slug = "mechwarrior-living-legends";
    const row = game(slug);
    expect(has(row)).toBe(true);
    expect(rentalProfileAllowed(slug + ":base")).toBe(false);
    expect(rotationFromIndex([row], new Map(), [], new Set([slug])).size).toBe(0);
    expect(has(game("re-volt-rvgl"))).toBe(false);
  });

  it("keeps every game that already had a server browser", () => {
    const slugs = listServerBrowserSlugs();
    expect([...dedicatedServerSlugs(slugs.map((s) => game(s)), [], [])].sort()).toEqual([...slugs].sort());
  });

  it("follows the catalog: feature tag and integrations block", () => {
    expect(has(game("some-new-game"))).toBe(false);
    expect(has(game("some-new-game", { features: ["Dedicated Servers"] }))).toBe(true);
    setCatalogIntegrations([["some-new-game", { dedicatedServer: { port: 30000, portEnd: 30010, protocol: "udp" } }]]);
    try {
      expect(has(game("some-new-game"))).toBe(true);
    } finally {
      setCatalogIntegrations([]);
    }
  });

  it("lists a game whose only server belongs to a public edition", () => {
    expect(has(game("quake-ii-enhanced"))).toBe(false);
    expect(has(game("quake-ii-enhanced"), [edition("quake-ii-enhanced", "original")])).toBe(true);
    expect(has(game("quake-ii-enhanced"), [edition("quake-ii-enhanced", "original", { visibility: "hidden" })])).toBe(false);
    expect(has(game("rollercoaster-tycoon"), [edition("rollercoaster-tycoon", "openrct2")])).toBe(true);
    expect(has(game("deus-ex-goty-edition"), [edition("deus-ex-goty-edition", "hx-coop")])).toBe(true);
  });

  it("leaves out official-service games despite their tag", () => {
    expect(has(game("planetside-2", { features: ["Dedicated Servers"] }))).toBe(false);
  });
});
