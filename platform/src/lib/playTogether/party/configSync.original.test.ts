import { afterEach, expect, it, vi } from "vitest";

const library = vi.hoisted(() => [] as object[]);
const selection = vi.hoisted(() => ({ game: "", editions: [] as object[] }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/Party", () => ({ default: {} }));
vi.mock("@/lib/models/LibraryEntry", () => ({ default: { find: () => ({ select: () => ({ lean: async () => library }) }) } }));
vi.mock("@/lib/models/LibraryModEntry", () => ({ default: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }));
vi.mock("@/lib/models/Presence", () => ({ default: { find: () => ({ select: () => ({ lean: async () =>
  [{ userId: "host", status: "playing", currentGameId: selection.game || "kerbal-space-program" },
   { userId: "guest", status: "playing", currentGameId: selection.game }] }) }) } }));
vi.mock("@/lib/catalog", () => ({ getGame: async (slug:string) => ({ slug }) }));
vi.mock("@/lib/editions", () => ({ listEditionsForGame: async (game:{slug:string}) =>
  game.slug === selection.game ? selection.editions :
  [{ slug: game.slug === "kerbal-space-program" ? "luna-multiplayer" : "syndwarsfx", isDefault: true }] }));
vi.mock("@/lib/realtime/sharedCache", () => ({ sharedCacheGet: async () => null, sharedCacheSet: vi.fn() }));
vi.mock("./people", () => ({ resolveUsernames: async () => new Map() }));
import { checkConfigSync } from "./configSync";

afterEach(() => { selection.game = ""; selection.editions = []; });

it("never substitutes a sibling Steam app if a pinned co-op client disappears", async () => {
  const gameSlug = selection.game = "scp-containment-breach";
  const client = (slug: string, appId: string) => ({
    gameSlug, slug, installMethod: "steam", installConfig: { steam: { appId } },
    status: "active", visibility: "public", features: ["Multiplayer"],
  });
  const host = { userId: "host", installed: true, editionSlug: "multiplayer", installedEditions: ["multiplayer"] };
  library.splice(0, library.length, host, { ...host, userId: "guest" });
  const sync = () => checkConfigSync("scp", { fresh: true, doc: {
    gameSlug, editionSlug: "labrat", leaderId: "host", members: [{ userId: "host" }, { userId: "guest" }],
  } });
  selection.editions = [client("multiplayer", "1782380")];
  expect(await sync()).toMatchObject({ status: 404 });
  selection.editions.push(client("labrat", "1402020"));
  expect(await sync()).toMatchObject({ sync: { editionSlug: "labrat", allInSync: false } });
  host.installedEditions.push("labrat");
  expect(await sync()).toMatchObject({ sync: { editionSlug: "labrat", allInSync: true } });
});

it("opens a public browser edition without marking the desktop game installed", async () => {
  selection.game = "example";
  const config = { browser: { playUrl: "https://example.org/play" } };
  const client = { slug:"web", status:"active", visibility:"public", features:["Multiplayer"],
    installMethod:"browser", installConfig:config };
  selection.editions = [client,{slug:"official", features:["Multiplayer"]}];
  library.length = 0;
  const sync = (editionSlug:string) => checkConfigSync("browser", {fresh:true,doc:{
    gameSlug:selection.game, editionSlug, leaderId:"host", members:[{userId:"host"}],
  }});
  expect(await sync("web")).toMatchObject({sync:{allInSync:true,browserEditionUrl:config.browser.playUrl}});
  expect(await sync("official")).toMatchObject({sync:{allInSync:false}});
  config.browser.playUrl = "file:///tmp/example";
  expect(await sync("web")).toMatchObject({sync:{allInSync:false}});
});

it.each([
  ["minecraft", "bedrock", "java"],
  ["teeworlds", "ddnet", "official"],
  ["team-fortress-2", "open-fortress", "tf2-classified"],
  ["rollercoaster-tycoon", "openrct2", "official"],
  ["old-school-runescape", "official", "steam"],
  ["everquest", "project-quarm", "project-99"],
  ["arma-cold-war-assault-remastered", "csla-ii", "fdfmod"],
] as const)("checks the chosen %s build for both players even with parent presence", async (gameSlug, editionSlug, sibling) => {
  selection.game = gameSlug;
  selection.editions = [{ slug: sibling, isDefault: true, features: ["Multiplayer"] },
    { slug: editionSlug, features: ["Online Multi-player"] }];
  const sync = () => checkConfigSync("client", { fresh: true, doc: {
    gameSlug, editionSlug, versionSelectedByHost: true, leaderId: "host",
    members: [{ userId: "host" }, { userId: "guest" }],
  } });
  const host = { userId: "host", installed: true, editionSlug: sibling, installedEditions: [String(sibling)] };
  const guest = { ...host, userId: "guest", editionSlug, installedEditions: [String(sibling)] };
  library.splice(0, library.length, host, guest);
  expect(await sync()).toMatchObject({ sync: { editionSlug, referenceSource: "party",
    allInSync: false, members: [{ hasEdition: false }, { hasEdition: false }] } });
  host.installedEditions.push(editionSlug);
  expect(await sync()).toMatchObject({ sync: { editionSlug, allInSync: false,
    members: [{ hasEdition: true }, { hasEdition: false }] } });
  guest.installedEditions.push(editionSlug);
  expect(await sync()).toMatchObject({ sync: { editionSlug, allInSync: true } });
});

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
