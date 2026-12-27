import { expect, it, vi } from "vitest";
import { listGames } from "@/lib/catalog";
import { GET } from "./route";

vi.mock("next/server", () => ({ connection: async () => {}, NextResponse: Response }));
vi.mock("@/lib/developers", () => ({ listDevelopers: async () => [] }));
vi.mock("@/lib/catalog", () => ({
  listGames: vi.fn(async () => ["published", "testing", "ready", "draft", "playtest", "watchlist"].map(status => ({
    status, slug: status, title: status, genres: ["Action"],
    launcherInstall: { private: "secret" }, longDescription: "large content",
  }))),
}));

it("serves only a small public projection, independent of the viewer", async () => {
  const response = await GET();
  expect(listGames).toHaveBeenCalledWith({ includeTesting: false });
  expect(response.headers.get("Cache-Control")).toContain("public, max-age=60");
  expect(await response.json()).toEqual([{
    slug: "published", title: "published", genre: "Action", searchTerms: "published Action",
  }]);
});
