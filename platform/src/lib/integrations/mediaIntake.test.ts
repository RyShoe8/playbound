import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  games: vi.fn(), game: vi.fn(), edition: vi.fn(), active: vi.fn(), create: vi.fn(), prefill: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { find: db.games, findOne: db.game } }));
vi.mock("@/lib/models/Edition", () => ({ default: { findOne: db.edition } }));
vi.mock("@/lib/models/IntegrationRun", () => ({ default: { findOne: db.active, create: db.create } }));
vi.mock("@/lib/developers", () => ({ ensureDeveloperExists: vi.fn() }));
vi.mock("@/lib/gameImport.server", () => ({ importGameFromUrl: db.prefill }));
vi.mock("@/lib/revalidateCatalog", () => ({ revalidateCatalog: vi.fn() }));
vi.mock("./overlay", () => ({ invalidateCatalogIntegrations: vi.fn() }));
import { queueRunFromUrl } from "./runs.server";

const query = (rows: unknown) => {
  const result = { lean: async () => rows, select: () => result, limit: () => result };
  return result;
};
const url = "https://store.steampowered.com/app/123/New_Name/";
const published = { slug: "original", status: "published" };
beforeEach(() => {
  vi.clearAllMocks();
  db.games.mockReturnValue(query([]));
  db.edition.mockReturnValue(query(null));
  db.active.mockReturnValue(query(null));
});
it("routes a published store match to the same Status before downloading anything", async () => {
  db.games.mockReturnValue(query([published]));
  await expect(queueRunFromUrl(url, null)).rejects.toMatchObject({ reviewSlug: "original" });
  expect(db.games).toHaveBeenCalledWith({ steamAppId: "123" });
  expect(db.prefill).not.toHaveBeenCalled();
  expect(db.create).not.toHaveBeenCalled();
});
it("does not create a second base game for an existing GitHub edition", async () => {
  db.edition.mockReturnValue(query({ gameSlug: "original" }));
  await expect(queueRunFromUrl("https://github.com/demo/game/releases", null)).rejects.toMatchObject({ reviewSlug: "original" });
  expect(db.edition).toHaveBeenCalledWith(expect.objectContaining({ "links.github": "https://github.com/demo/game" }));
  expect(db.prefill).not.toHaveBeenCalled();
});
it("reuses an existing run without downloading or queuing again", async () => {
  const draft = { ...published, status: "draft" };
  db.games.mockReturnValue(query([draft]));
  db.game.mockReturnValue(query(draft));
  db.active.mockReturnValue(query({ _id: "already-running", slug: "original", state: "running" }));
  expect(await queueRunFromUrl(url, null)).toMatchObject({ id: "already-running" });
  expect(db.prefill).not.toHaveBeenCalled();
  expect(db.create).not.toHaveBeenCalled();
});
it("refuses ambiguous IDs instead of choosing a record by title", async () => {
  db.games.mockReturnValue(query([published, { slug: "copy" }]));
  await expect(queueRunFromUrl(url, null)).rejects.toThrow("Multiple games");
  expect(db.create).not.toHaveBeenCalled();
});
