import { beforeEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ browserPlayable: true, launchMethods: [] as string[] }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/Party", () => ({ default: {} }));
vi.mock("@/lib/models/LibraryEntry", () => ({ default: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }));
vi.mock("@/lib/models/LibraryModEntry", () => ({ default: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }));
vi.mock("@/lib/models/Presence", () => ({ default: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }));
vi.mock("@/lib/catalog", () => ({ getGame: async () => ({ slug: "bigboard", features: ["Multiplayer"], website: "https://bigboard.games/", ...fixture }) }));
vi.mock("@/lib/editions", () => ({ listEditionsForGame: async () => [] }));
vi.mock("@/lib/realtime/sharedCache", () => ({ sharedCacheGet: async () => null, sharedCacheSet: vi.fn() }));
vi.mock("./people", () => ({ resolveUsernames: async () => new Map([["host", "Host"], ["guest", "Guest"]]) }));
import { checkConfigSync } from "./configSync";

beforeEach(() => { fixture.browserPlayable = true; fixture.launchMethods = []; });
const sync = (fields: object = {}) => checkConfigSync("browser-test", { fresh: true, doc: {
  gameSlug: "bigboard", leaderId: "host", members: [{ userId: "host" }, { userId: "guest" }], ...fields,
} });

it("lets browser party members ready up without fabricating an installed copy", async () => {
  const result = await sync();
  expect(result).toMatchObject({ sync: { allInSync: true, referenceSource: "party" } });
  if ("sync" in result) for (const member of result.sync.members) {
    expect(member).toMatchObject({ hasGame: true, hasEdition: true, installedEditionSlug: null });
  }
});

it("still requires installation for a desktop build, a selected edition or selected mods", async () => {
  for (const fields of [{ editionSlug: "desktop" }, { modSlugs: ["custom-mod"] }]) {
    expect(await sync(fields)).toMatchObject({ sync: { allInSync: false } });
  }
  fixture.launchMethods = ["install"];
  expect(await sync()).toMatchObject({ sync: { allInSync: false } });
  fixture.launchMethods = [];
  fixture.browserPlayable = false;
  expect(await sync()).toMatchObject({ sync: { allInSync: false } });
});
