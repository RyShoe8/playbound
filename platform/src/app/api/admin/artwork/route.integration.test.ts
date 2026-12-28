import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import CatalogGame from "@/lib/models/CatalogGame";
import EditionModel from "@/lib/models/Edition";
import type { ArtworkRow } from "@/lib/admin/artwork";
import { GET } from "./route";

let allowed = false;
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminViewSession: async () => ({ error: allowed ? null : new Response(null, { status: 403 }) }),
}));
vi.mock("@/lib/db", () => ({ default: async () => {} }));

let server: MongoMemoryServer;
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  const game = {
    slug: "art-cove-test",
    title: "Cove",
    coverImage: "/games/cove/cover.png",
    screenshots: ["/games/cove/wide.png"],
    status: "published",
    platforms: ["Windows"],
    launchMethods: ["install"],
  };
  await CatalogGame.collection.insertMany([
    game,
    { ...game, slug: "art-hill-test", title: "Hill", screenshots: [], coverImage: "" },
    { ...game, slug: "art-sea-test", title: "Sea", status: "testing" },
  ]);
  const build = {
    gameSlug: game.slug,
    slug: "blue",
    name: "Blue",
    type: "community",
    status: "active",
    visibility: "public",
    branding: { heroImage: "/editions/cove/blue.webp" },
  };
  await EditionModel.collection.insertMany([
    build,
    { ...build, slug: "gray", branding: {} },
    { ...build, slug: "shared", branding: { heroImage: game.coverImage } },
    { ...build, slug: "hidden", visibility: "hidden" },
    { ...build, slug: "old", status: "retired" },
    { ...build, slug: "removed", suppressesSeed: true },
  ]);
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

it("checks read access before querying the catalog", async () => {
  allowed = false;
  const find = vi.spyOn(CatalogGame, "find");
  try {
    expect((await GET()).status).toBe(403);
    expect(find).not.toHaveBeenCalled();
  } finally {
    find.mockRestore();
  }
});
it("separates stored, inherited, virtual and non-public records without writes", async () => {
  allowed = true;
  const initial = await EditionModel.collection.find().toArray();
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  const { rows }: { rows: ArtworkRow[] } = await response.json();
  const published = rows.filter((row) => row.public);
  const other = rows.filter((row) => !row.public);
  expect(published).toHaveLength(6);
  expect(published).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        title: "Cove",
        source: "Screenshot",
        wide: "/games/cove/wide.png",
        storedCover: "/games/cove/cover.png",
      }),
      expect.objectContaining({
        kind: "Edition",
        editionSlug: "blue",
        source: "Edition art",
        wide: "/editions/cove/blue.webp",
        editor: expect.stringMatching(/editions\/[0-9a-f]+\/edit$/),
      }),
      expect.objectContaining({
        editionSlug: "shared",
        source: "Edition art",
        storedCover: "/games/cove/cover.png",
      }),
      expect.objectContaining({
        editionSlug: "gray",
        source: "Inherited",
        storedCover: null,
        wide: "/games/cove/wide.png",
      }),
      expect.objectContaining({
        gameSlug: "art-hill-test",
        kind: "Virtual edition",
        source: "Missing",
        storedCover: null,
      }),
    ]),
  );
  expect(other.map((r) => r.editionSlug)).toEqual(expect.arrayContaining(["hidden", "old"]));
  expect(other.some((r) => r.status === "testing")).toBe(true);
  expect(rows.some((r) => r.editionSlug === "removed")).toBe(false);
  expect(await EditionModel.collection.find().toArray()).toEqual(initial);
  expect(await CatalogGame.countDocuments()).toBe(3);
});
it("does not serve a fallback report on a database failure", async () => {
  allowed = true;
  const find = vi.spyOn(CatalogGame, "find").mockImplementationOnce(() => {
    throw Error("private database error");
  });
  try {
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private database error");
  } finally {
    find.mockRestore();
  }
});
