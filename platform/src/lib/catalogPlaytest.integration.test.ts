import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const effects = vi.hoisted(() => ({
  denied: false,
  includeTesting: false,
  queue: vi.fn(),
  deliver: vi.fn(),
  provision: vi.fn(),
  invalidate: vi.fn(),
}));

// An isolated local database only; no production credentials or outbound effects.
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: effects.invalidate,
}));
vi.mock("@/lib/instanceMemo", () => ({
  instanceMemo: (_key: string, _ttl: number, read: () => unknown) => read(),
}));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminSession: async () => ({ error: effects.denied ? new Response(null, { status: 403 }) : null }),
  requireAdminViewSession: async () => ({ error: effects.denied ? new Response(null, { status: 403 }) : null }),
}));
vi.mock("@/lib/requestIncludesTesting", () => ({ requestIncludesTesting: async () => effects.includeTesting }));
vi.mock("@/lib/gameOwnerAssignment", () => ({
  resolveGameOwnerUserId: async () => null,
  notifyGameAssigned: vi.fn(),
  isNewGameAssignment: () => false,
}));
vi.mock("@/lib/developers", () => ({
  ensureDeveloperExists: async (slug: string, name: string) => ({ slug, name }),
  listDevelopers: async () => [],
}));
vi.mock("@/lib/renameGameSlug", () => ({ cascadeGameSlugRename: vi.fn(), staticReferenceWarning: vi.fn() }));
vi.mock("@/lib/discordGameAnnouncement", () => ({ queueGameAnnouncement: effects.queue, deliverGameAnnouncement: effects.deliver }));
vi.mock("@/lib/discordProvision", () => ({ requestDiscordProvision: effects.provision, hasPlayboundDiscordChannel: () => true }));

import CatalogGame from "./models/CatalogGame";
import Edition from "./models/Edition";
import CatalogMod from "./models/CatalogMod";
import { CATALOG_STATUSES, normalizeStatus, shouldStampPublishedAt, withSyncedPublished } from "./catalogStatus";
import { gamePayloadSchema } from "./gamePayload";
import { modPayloadSchema } from "./modPayload";
import { getGame, listGames } from "./catalog";
import { GET as adminList, POST as createGame } from "@/app/api/admin/games/route";
import { PATCH as editGame } from "@/app/api/admin/games/[slug]/route";
import { PATCH as changeStatus } from "@/app/api/admin/games/[slug]/status/route";
import { GET as searchPublicEditions } from "@/app/api/editions/route";
import { GET as readPublicEdition } from "@/app/api/editions/[id]/route";
import { getEditionById } from "./editions";

const fixture = {
  slug: "playtest-fixture",
  title: "Playable Demo",
  tagline: "An unreleased game with the normal game features",
  description: "An isolated catalog fixture for the private Playtest backend.",
  developerSlug: "test-studio",
  developerName: "Test Studio",
  genres: ["Action"],
  tags: ["Co-op"],
  license: "Proprietary",
  releaseYear: 2027,
  sizeMB: 400,
  platforms: ["Windows", "macOS", "Linux"],
  features: ["Multiplayer", "Co-op", "Controller Support", "Dedicated Servers"],
  maxPlayers: 4,
  launchMethods: ["install", "server"],
  website: "https://example.com/demo",
  art: { from: "#000000", to: "#111111", icon: "Gamepad2" },
  coverImage: "https://example.com/cover.png",
  screenshots: ["https://example.com/shot.png"],
  videos: ["https://example.com/trailer.mp4"],
  systemRequirements: { min: "4 GB RAM", recommended: "8 GB RAM" },
  launcherInstall: {
    enabled: true,
    kind: "direct-zip",
    url: "https://example.com/windows.zip",
    urlMac: "https://example.com/mac.zip",
    urlLinux: "https://example.com/linux.zip",
    exeHint: "Demo.exe",
  },
  longDescription: "The full editorial content remains on the original game document.",
  thatOneThing: "A playable preview uses the same game pipeline.",
  multiplayerGamingSteps: [{ text: "Create a party and invite up to three other players." }],
  status: "playtest",
  published: true, // Explicit status must override a stale/client-supplied boolean.
};
const params = () => ({ params: Promise.resolve({ slug: fixture.slug }) });
const request = (body: unknown, method = "PATCH") => new Request("http://localhost/api/admin/games", {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "playtest-status-test" });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  effects.denied = false;
  effects.includeTesting = false;
  vi.clearAllMocks();
  await Promise.all([CatalogGame.deleteMany({}), Edition.deleteMany({})]);
});

describe("private Playtest game backend", () => {
  it("accepts Playtest as a game status without changing mod statuses or publication meaning", () => {
    expect(gamePayloadSchema.shape.status.parse("playtest")).toBe("playtest");
    expect(modPayloadSchema.shape.status.safeParse("playtest").success).toBe(false);
    expect((CatalogMod.schema.path("status") as { enumValues?: string[] }).enumValues).not.toContain("playtest");
    expect(normalizeStatus({ status: "playtest", published: true })).toBe("playtest");
    expect(withSyncedPublished({ status: "playtest", published: true }).published).toBe(false);
    expect(shouldStampPublishedAt({ status: "draft" }, "playtest")).toBe(false);
    expect(shouldStampPublishedAt({ status: "playtest" }, "published")).toBe(true);
  });

  it("creates and edits a full game through existing admin endpoints without publishing or announcing it", async () => {
    const created = await createGame(request(fixture, "POST"));
    expect(await created.json()).toMatchObject({ success: true, slug: fixture.slug });
    expect(created.status).toBe(201);
    const before = await CatalogGame.findOne({ slug: fixture.slug }).lean();
    expect(before).toMatchObject({ status: "playtest", published: false, publishedAt: null, launcherInstall: fixture.launcherInstall });

    const edited = await editGame(request({ ...fixture, thatOneThing: "Updated editorial." }), params());
    expect(edited.status).toBe(200);
    const stored = await CatalogGame.findOne({ slug: fixture.slug }).lean();
    expect(String(stored?._id)).toBe(String(before?._id));
    expect(stored).toMatchObject({
      status: "playtest", published: false, publishedAt: null,
      features: fixture.features, maxPlayers: 4, platforms: fixture.platforms,
      launcherInstall: fixture.launcherInstall, screenshots: fixture.screenshots,
      videos: fixture.videos, systemRequirements: fixture.systemRequirements,
      longDescription: fixture.longDescription, thatOneThing: "Updated editorial.",
    });
    expect(effects.queue).not.toHaveBeenCalled();
    expect(effects.deliver).not.toHaveBeenCalled();
    expect(effects.provision).not.toHaveBeenCalled();
    expect(effects.invalidate).toHaveBeenCalledWith("catalog", { expire: 0 });
  });

  it("keeps status changes on the same identity with controls, install recipes and edition links intact", async () => {
    const controls = { notes: "Existing controller bindings", schemes: [] };
    const original = await CatalogGame.create({ ...fixture, status: "published", controls });
    const edition = await Edition.create({ gameSlug: fixture.slug, slug: "demo", name: "Demo" });
    const response = await changeStatus(request({ status: "playtest" }), params());
    expect(await response.json()).toMatchObject({ ok: true, status: "playtest", published: false });
    expect(response.status).toBe(200);
    const stored = await CatalogGame.findById(original._id).lean();
    expect(stored).toMatchObject({ controls, launcherInstall: fixture.launcherInstall, features: fixture.features });
    expect((await Edition.findById(edition._id).lean())?.gameSlug).toBe(fixture.slug);
    expect(await CatalogGame.countDocuments()).toBe(1);
    expect(effects.queue).not.toHaveBeenCalled();
    expect(effects.deliver).not.toHaveBeenCalled();
  });

  it("includes Playtest in the ordinary admin catalog but excludes it from public and preview reads", async () => {
    for (const status of CATALOG_STATUSES) {
      await CatalogGame.create({ ...fixture, slug: `game-${status}`, status, published: true });
    }
    // Also retain support for pre-status legacy publications.
    await CatalogGame.collection.insertOne({ ...fixture, slug: "legacy", status: undefined, published: true });
    await CatalogGame.collection.updateOne({ slug: "legacy" }, { $unset: { status: "" } });
    const admin = await adminList(new Request("http://localhost/api/admin/games"));
    const data = await admin.json();
    expect(data.games.find((g: { slug: string }) => g.slug === "game-playtest")).toMatchObject({ status: "playtest", published: false });
    expect((await listGames()).map((g) => g.slug).sort()).toEqual(["game-published", "legacy"]);
    expect((await listGames({ includeTesting: true })).map((g) => g.slug).sort()).toEqual(["game-published", "game-ready", "game-testing", "legacy"]);
    expect(await getGame("game-playtest")).toBeUndefined();
    expect(await getGame("game-playtest", { includeTesting: true })).toBeUndefined();
    expect(await getGame("game-playtest", { includeUnpublished: true })).toMatchObject({ status: "playtest", launcherInstall: fixture.launcherInstall });
  });

  it("still requires admin authorization and rejects invalid statuses without writing", async () => {
    await CatalogGame.create({ ...fixture, status: "draft", published: false });
    effects.denied = true;
    expect((await changeStatus(request({ status: "playtest" }), params())).status).toBe(403);
    expect((await createGame(request(fixture, "POST"))).status).toBe(403);
    expect((await editGame(request(fixture), params())).status).toBe(403);
    effects.denied = false;
    expect((await changeStatus(request({ status: "playtests" }), params())).status).toBe(400);
    expect((await CatalogGame.findOne({ slug: fixture.slug }).lean())?.status).toBe("draft");
  });

  it("does not expose a Playtest through public edition search or direct edition/install reads", async () => {
    const editions = new Map<string, string>();
    for (const status of ["playtest", "testing", "published"] as const) {
      const slug = `game-${status}`;
      await CatalogGame.create({ ...fixture, slug, status, published: status === "published" });
      const edition = await Edition.create({ gameSlug: slug, slug: "demo", name: `Demo ${status}`, visibility: "public" });
      editions.set(status, String(edition._id));
      if (status === "playtest") {
        await Edition.insertMany(Array.from({ length: 25 }, (_, index) => ({
          gameSlug: slug, slug: `demo-${index}`, name: `Demo private ${index}`, visibility: "public",
        })));
      }
    }
    const search = await searchPublicEditions(new Request("http://localhost/api/editions?q=Demo"));
    expect((await search.json()).editions.map((edition: { gameSlug: string }) => edition.gameSlug)).toEqual(["game-published"]);
    const read = (status: string) => readPublicEdition(new Request("http://localhost/api/editions"), {
      params: Promise.resolve({ id: editions.get(status)! }),
    });
    expect((await read("published")).status).toBe(200);
    expect((await read("testing")).status).toBe(404);
    expect((await read("playtest")).status).toBe(404);
    effects.includeTesting = true;
    expect((await read("testing")).status).toBe(200);
    expect((await read("playtest")).status).toBe(404);
    // The existing CMS editor's direct read remains available for authoring.
    expect(await getEditionById(editions.get("playtest")!)).toMatchObject({ gameSlug: "game-playtest" });
  });
});
