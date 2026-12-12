import { beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ library: [] as object[], mods: [] as object[] }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/Party", () => ({ default: {} }));
vi.mock("@/lib/models/LibraryEntry", () => ({ default: { find: () => ({ select: () => ({ lean: async () => fixture.library }) }) } }));
vi.mock("@/lib/models/LibraryModEntry", () => ({ default: { find: () => ({ select: () => ({ lean: async () => fixture.mods }) }) } }));
vi.mock("@/lib/models/Presence", () => ({ default: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }));
vi.mock("@/lib/catalog", () => ({ getGame: async () => ({ slug: "arma-cold-war-assault-remastered" }) }));
vi.mock("@/lib/editions", () => ({ listEditionsForGame: async () => [
  { slug: "official", name: "Base", features: ["Multiplayer"] },
  { slug: "fdfmod", name: "FDFMOD", features: ["Multiplayer"] },
] }));
vi.mock("@/lib/realtime/sharedCache", () => ({ sharedCacheGet: async () => null, sharedCacheSet: vi.fn() }));
vi.mock("./people", () => ({ resolveUsernames: async () => new Map([["host", "Host"], ["guest", "Guest"]]) }));

import { checkConfigSync } from "./configSync";

beforeEach(() => {
  fixture.library = [
    { userId: "host", installed: true, editionSlug: "fdfmod", installedEditions: ["official", "fdfmod"] },
    { userId: "guest", installed: true, editionSlug: "official", installedEditions: ["official"] },
  ];
  fixture.mods = [{ userId: "host", modSlug: "arma-cwr-amazing-animation" }];
});

async function sync(editionSlug: string, modSlugs: string[] = []) {
  return checkConfigSync("arma-test", { fresh: true, doc: {
    gameSlug: "arma-cold-war-assault-remastered", leaderId: "host",
    editionSlug, modSlugs, members: [{ userId: "host" }, { userId: "guest" }],
  } });
}

it("keeps a base-game party unmodded even when the host defaults to an edition and has optional mods", async () => {
  expect(await sync("official")).toMatchObject({ sync: {
    editionSlug: "official", modSlugs: [], referenceSource: "party", allInSync: true,
  } });
});

it("requires the selected edition and does not substitute the host's installed optional mods", async () => {
  const result = await sync("fdfmod");
  expect(result).toMatchObject({ sync: { editionSlug: "fdfmod", modSlugs: [], allInSync: false } });
  if ("sync" in result) expect(result.sync.members.find(member => member.userId === "guest")?.hasEdition).toBe(false);
});

it("tells every member to install an explicitly selected mod that they lack", async () => {
  const result = await sync("official", ["arma-cwr-mfcti"]);
  expect(result).toMatchObject({ sync: { modSlugs: ["arma-cwr-mfcti"], allInSync: false } });
  if ("sync" in result) for (const member of result.sync.members) expect(member.missingMods).toEqual(["arma-cwr-mfcti"]);
});

it("rechecks selected mod builds after the guest updates, without changing join eligibility", async () => {
  const modSlug = "arma-cwr-mfcti";
  const guest = { userId: "guest", modSlug, version: "1.0" };
  fixture.mods = [{userId: "host", modSlug, version: "1.1"}, guest];
  const party = () => sync("official", [modSlug]);
  expect(await party()).toMatchObject({sync: {allInSync: true, members: [
    {userId: "host", versionGaps: []},
    {userId: "guest", versionGaps: [{kind: "mod", slug: modSlug, theirs: "1.0", host: "1.1", behind: true}]}
  ]}});
  guest.version = "1.2";
  expect(await party()).toMatchObject({sync:{members:[{}, {versionGaps:[{behind:false}]}]}});
  guest.version = "1.1";
  expect(await party()).toMatchObject({sync:{allInSync:true, members:[{}, {versionGaps:[]}]}});
});
