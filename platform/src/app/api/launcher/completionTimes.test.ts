import { expect, it, vi } from "vitest";
import { GET as gameDetails } from "./games/[slug]/route";
import { GET as editions } from "./editions/route";

vi.mock("@/lib/catalog", () => ({
  getGame: async () => ({ slug: "marathon-2", title: "Marathon 2", art: {}, installSteps: ["Install"] }),
}));
vi.mock("@/lib/requestIncludesTesting", () => ({ requestIncludesTesting: async () => false }));
vi.mock("@/lib/editions", () => ({
  listEditionsForGames: async () => new Map([["marathon-2", ["marathon-infinity", "unknown"].map(slug => ({
    slug, name: slug, visibility: "public", status: "active", installMethod: "manual", branding: {}, installConfig: {},
  }))]]),
}));
vi.mock("@/lib/editionInstall", () => ({ resolveInstallAction: () => null }));
vi.mock("@/lib/launcherInstall", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/launcherInstall")>(),
  isPcInstallCandidate: () => false,
  sizeLabelFromMB: () => null, absoluteMediaUrl: () => null, hasServerBrowser: () => false, supportsMultiplayer: () => false,
}));
vi.mock("@/lib/developers", () => ({ listDevelopers: async () => [] }));
vi.mock("@/lib/mods", () => ({ listMods: async () => [] }));
vi.mock("@/lib/masterCopy", () => ({ toLauncherUnlocks: () => ({ games: [], standaloneGames: [] }) }));
vi.mock("@/lib/access/tiers", () => ({ gameAccessTiers: async () => ({}), tierFor: () => null }));
vi.mock("@/lib/commerce/affiliates", () => ({ getStoreAffiliateMap: async () => ({}) }));
vi.mock("@/lib/commerce/physicalCopies", () => ({ physicalCopies: async () => [], physicalCopiesByPlatform: async () => ({ pc: [], mac: [] }) }));
vi.mock("@/lib/launcherCommerce", () => ({ accessFieldsForLauncher: () => ({}), toLauncherCommerce: () => null }));

it("sends separate completion records for the game and edition through launcher endpoints", async () => {
  const req = new Request("https://playbound.club/api/launcher/games/marathon-2");
  const game = await gameDetails(req, { params: Promise.resolve({ slug: "marathon-2" }) });
  expect(game.status).toBe(200);
  expect((await game.json()).completionTimes.sourceUrl).toMatch(/5610$/);
  const response = await editions(new Request("https://playbound.club/api/launcher/editions?stores=1&game=marathon-2"));
  expect(response.status).toBe(200);
  const { editions: entries } = await response.json();
  expect(entries[0].completionTimes.sourceUrl).toMatch(/5611$/);
  expect(entries[1].completionTimes).toBeNull();
});
