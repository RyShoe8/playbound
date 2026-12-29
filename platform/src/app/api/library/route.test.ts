import { beforeEach, describe, expect, it, vi } from "vitest";

const getServerSession = vi.fn();
const getGame = vi.fn();
const getEditionBySlug = vi.fn();
const findOneAndUpdate = vi.fn();
const updateMany = vi.fn();
const revalidateLibraryPages = vi.fn();
const userFromLauncherBearer = vi.fn();
const find = vi.fn();
const ownedSources = vi.fn();
vi.mock("@/lib/library/ownedSources", () => ({ ownedSources: (...args: unknown[]) => ownedSources(...args) }));

vi.mock("next-auth/next", () => ({ getServerSession: (...args: unknown[]) => getServerSession(...args) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/library", () => ({
  userFromLauncherBearer: (...args: unknown[]) => userFromLauncherBearer(...args),
}));
vi.mock("@/lib/multiPass/store",()=>({membership:async()=>({active:false})}));
vi.mock("@/lib/multiPass/access",()=>({exclusiveLibrary:async()=>[]}));
vi.mock("@/lib/db", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/models/ImportedDeviceLibrary", () => ({
  default: { find: () => ({ select: () => ({ lean: async () => [] }) }) },
}));
vi.mock("@/lib/catalog", () => ({
  getGame: (...args: unknown[]) => getGame(...args),
  gamesFor: vi.fn(async () => []),
}));
vi.mock("@/lib/editions", () => ({
  getEditionBySlug: (...args: unknown[]) => getEditionBySlug(...args),
}));
vi.mock("@/lib/models/LibraryEntry", () => ({
  default: {
    findOneAndUpdate: (...args: unknown[]) => ({ lean: async () => findOneAndUpdate(...args) }),
    updateMany: (...args: unknown[]) => updateMany(...args),
    find: (...args: unknown[]) => ({ sort: () => ({ lean: async () => find(...args) }) }),
  },
}));
vi.mock("@/lib/libraryCascade", () => ({
  revalidateLibraryPages: (...args: unknown[]) => revalidateLibraryPages(...args),
  removeLibraryModsForGame: vi.fn(),
}));
vi.mock("@/lib/telemetry/server/trackServerEvent", () => ({ trackServerEvent: vi.fn(async () => undefined) }));

import { DELETE, GET, POST } from "./route";

const request = (url: string, init?: RequestInit) =>
  new Request(url, { ...init, headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0", ...(init?.headers ?? {}) } });

describe("library editions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getServerSession.mockResolvedValue({ user: { id: "user1" } });
    getGame.mockResolvedValue({ slug: "alien-swarm", title: "Alien Swarm", browserPlayable: false });
    getEditionBySlug.mockResolvedValue({ slug: "alien-swarm-reactive-drop" });
    findOneAndUpdate.mockResolvedValue({
      gameSlug: "alien-swarm",
      installed: false,
      saved: true,
      addedAt: new Date("2026-10-01"),
      savedEditions: ["alien-swarm-reactive-drop"],
    });
    updateMany.mockResolvedValue({ modifiedCount: 1 });
    userFromLauncherBearer.mockResolvedValue(null);
    find.mockResolvedValue([]);
  });

  it("adds an edition to savedEditions without claiming it is installed", async () => {
    const res = await POST(
      request("http://localhost/api/library", {
        method: "POST",
        body: JSON.stringify({ slug: "alien-swarm", editionSlug: "alien-swarm-reactive-drop", intent: "save" }),
      })
    );
    expect(res.status).toBe(201);
    const [filter, update] = findOneAndUpdate.mock.calls[0];
    expect(filter).toMatchObject({ userId: "user1", gameSlug: "alien-swarm" });
    expect(update.$addToSet).toEqual({ savedEditions: "alien-swarm-reactive-drop" });
    expect(update.$setOnInsert).toMatchObject({ saved: true, installed: false });
    expect(update.$set).not.toHaveProperty("installed");
    expect((await res.json()).savedEditions).toEqual(["alien-swarm-reactive-drop"]);
  });

  it("refuses an edition the game does not have, and bad slugs", async () => {
    getEditionBySlug.mockResolvedValue(undefined);
    const unknown = await POST(
      request("http://localhost/api/library", {
        method: "POST",
        body: JSON.stringify({ slug: "alien-swarm", editionSlug: "nope" }),
      })
    );
    expect(unknown.status).toBe(404);
    const malformed = await POST(
      request("http://localhost/api/library", {
        method: "POST",
        body: JSON.stringify({ slug: "alien-swarm", editionSlug: "../x" }),
      })
    );
    expect(malformed.status).toBe(400);
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("removes only the saved edition and keeps the game", async () => {
    const res = await DELETE(
      request("http://localhost/api/library?slug=alien-swarm&editionSlug=alien-swarm-reactive-drop", { method: "DELETE" })
    );
    expect(res.status).toBe(200);
    expect(updateMany.mock.calls[0][1].$pull).toEqual({ savedEditions: "alien-swarm-reactive-drop" });
    expect(updateMany.mock.calls[0][0]).toEqual({ userId: "user1", gameSlug: "alien-swarm" });
  });

  it("requires a signed-in user", async () => {
    getServerSession.mockResolvedValue(null);
    const res = await POST(
      request("http://localhost/api/library", {
        method: "POST",
        body: JSON.stringify({ slug: "alien-swarm", editionSlug: "alien-swarm-reactive-drop" }),
      })
    );
    expect(res.status).toBe(401);
  });

  it("accepts the launcher's bearer token when there is no site session", async () => {
    getServerSession.mockResolvedValue(null);
    userFromLauncherBearer.mockResolvedValue({ _id: "launcher-user" });
    const res = await POST(
      request("http://localhost/api/library", {
        method: "POST",
        headers: { authorization: "Bearer tok", "user-agent": "playbound-launcher" },
        body: JSON.stringify({ slug: "alien-swarm", editionSlug: "alien-swarm-reactive-drop", intent: "save" }),
      })
    );
    expect(res.status).toBe(201);
    expect(findOneAndUpdate.mock.calls[0][0]).toMatchObject({ userId: "launcher-user", platform: "desktop" });
  });

  it("refuses a bearer token that matches no launcher", async () => {
    getServerSession.mockResolvedValue(null);
    const res = await DELETE(
      request("http://localhost/api/library?slug=alien-swarm&editionSlug=alien-swarm-reactive-drop", {
        method: "DELETE",
        headers: { authorization: "Bearer stale" },
      })
    );
    expect(res.status).toBe(401);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("filters by confirmed base installs and exact linked products while keeping saved editions separate", async () => {
    getServerSession.mockResolvedValue({ user: { id: "viewer" } });
    ownedSources.mockResolvedValue({ libraries: [{ games: [{ catalogSlug: "store" }, { catalogSlug: "linked" }, { title: "Unmatched" }] }] });
    find.mockResolvedValue([
      { gameSlug: "legacy", installed: true },
      { gameSlug: "standalone", installed: true, editionSlug: "remix" },
      { gameSlug: "both", installed: true, editionSlug: "remix", installedEditions: ["official", "remix"] },
      { gameSlug: "redirect", installed: true, source: "store_redirect" },
      { gameSlug: "saved", saved: true, savedEditions: ["one"] },
      { gameSlug: "store", installed: true },
    ]);
    const response = await GET(request("http://localhost/api/library?scope=editions"));
    expect(ownedSources).toHaveBeenCalledWith("viewer", false);
    expect(await response.json()).toEqual({
      entries: ["legacy", "both", "store", "linked"].map(gameSlug => ({ gameSlug, baseOwned: true })),
      installedEditionsByGame: { standalone: ["remix"], both: ["official", "remix"] },
      savedEditionsByGame: { saved: ["one"] },
    });
  });

  it("lists confirmed named installs across devices, including legacy single-edition rows", async () => {
    getServerSession.mockResolvedValue({user:{id:"viewer"}});
    const record = {gameSlug:"cove", installed:true, addedAt:new Date("2026-10-01")};
    find.mockResolvedValue([
      {...record, platform:"desktop", editionSlug:"blue", installedEditions:["blue","green"]},
      {...record, platform:"android", editionSlug:"classic"},
      {...record, platform:"ios", source:"store_redirect", editionSlug:"gold"},
      {...record, gameSlug:"forest", platform:"desktop"},
      {...record, gameSlug:"sea", platform:"desktop", installed:false, saved:true, editionSlug:"old"},
    ]);
    const response = await GET(request("http://localhost/api/library", {}));
    expect((await response.json()).installedEditionsByGame).toEqual({cove:["blue","green","classic"]});
  });

  it("lists saved editions by game for the launcher", async () => {
    getServerSession.mockResolvedValue(null);
    userFromLauncherBearer.mockResolvedValue({ _id: "launcher-user" });
    find.mockResolvedValue([
      { gameSlug: "alien-swarm", platform: "desktop", installed: false, saved: false, savedEditions: ["alien-swarm-reactive-drop"], addedAt: new Date("2026-10-01") },
    ]);
    const res = await GET(
      request("http://localhost/api/library", { headers: { authorization: "Bearer tok", "user-agent": "playbound-launcher" } })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(find.mock.calls[0][0]).toMatchObject({ userId: "launcher-user" });
    expect(body.savedEditionsByGame).toEqual({ "alien-swarm": ["alien-swarm-reactive-drop"] });
    expect(body.entries).toEqual([]);
  });
});
