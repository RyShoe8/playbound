import { expect, it, vi } from "vitest";

const library = vi.hoisted(() => [] as object[]);
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/Party", () => ({ default: {} }));
vi.mock("@/lib/models/LibraryEntry", () => ({ default: { find: () => ({ select: () => ({ lean: async () => library }) }) } }));
vi.mock("@/lib/models/LibraryModEntry", () => ({ default: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }));
vi.mock("@/lib/models/Presence", () => ({ default: { find: () => ({ select: () => ({ lean: async () =>
  [{ userId: "host", status: "playing", currentGameId: "kerbal-space-program" }] }) }) } }));
vi.mock("@/lib/catalog", () => ({ getGame: async (slug:string) => ({ slug }) }));
vi.mock("@/lib/editions", () => ({ listEditionsForGame: async (game:{slug:string}) =>
  [{ slug: game.slug === "kerbal-space-program" ? "luna-multiplayer" : "syndwarsfx", isDefault: true }] }));
vi.mock("@/lib/realtime/sharedCache", () => ({ sharedCacheGet: async () => null, sharedCacheSet: vi.fn() }));
vi.mock("./people", () => ({ resolveUsernames: async () => new Map() }));
import { checkConfigSync } from "./configSync";

it("requires the DOS game on both machines even if the host defaults to the port", async () => {
  const sync = () => checkConfigSync("original", { fresh: true, doc: {
    gameSlug: "syndicate-wars", leaderId: "host", editionSlug: "syndwarsfx",
    members: [{ userId: "host" }, { userId: "guest" }],
  } });
  const host = { userId: "host", installed: true, editionSlug: "syndwarsfx", installedEditions: ["syndwarsfx"] };
  const guest = { ...host, userId: "guest", installedEditions: ["syndwarsfx"] };
  library.splice(0, library.length, host, guest);
  expect(await sync()).toMatchObject({ sync: { editionSlug: "official", referenceSource: "party",
    allInSync: false, members: [{ hasEdition: false }, { hasEdition: false }] } });
  host.installedEditions.push("official");
  expect(await sync()).toMatchObject({ sync: { editionSlug: "official", referenceSource: "host",
    allInSync: false, members: [{ hasEdition: true }, { hasEdition: false }] } });
  guest.installedEditions.push("__base__");
  expect(await sync()).toMatchObject({ sync: { editionSlug: "official", allInSync: true } });
});

it("never matches a solo host to a guest with the only listed multiplayer edition", async () => {
  const sync = () => checkConfigSync("luna", { fresh: true, doc: {
    gameSlug: "kerbal-space-program", leaderId: "host", editionSlug: "official",
    members: [{ userId: "host" }, { userId: "guest" }],
  } });
  const host = {userId:"host",installed:true,editionSlug:"official",installedEditions:["official"]};
  const guest = {userId:"guest",installed:true,editionSlug:"luna-multiplayer",installedEditions:["luna-multiplayer"]};
  library.splice(0,library.length,host,guest);
  expect(await sync()).toMatchObject({sync:{editionSlug:"luna-multiplayer",referenceSource:"party",
    allInSync:false,members:[{hasEdition:false},{hasEdition:true}]}});
  host.installedEditions.push("luna-multiplayer");
  expect(await sync()).toMatchObject({sync:{editionSlug:"luna-multiplayer",referenceSource:"host",allInSync:true}});
});
