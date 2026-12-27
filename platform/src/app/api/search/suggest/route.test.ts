import { expect, it, vi } from "vitest";
const searchGames = vi.hoisted(() => vi.fn());
vi.mock("@/lib/catalog", () => ({ searchGames }));
import { GET } from "./route";

const ask = async (q: string) => (await GET(new Request("https://playbound.test/api/search/suggest?q=" + encodeURIComponent(q)))).json();

it("suggests at most six published games by name", async () => {
  searchGames.mockResolvedValue(Array.from({ length: 9 }, (_, i) => ({ slug: "doom-" + i, title: "Doom " + i, aliases: [], tags: [], genres: ["FPS"], description: "long" })));
  const { games } = await ask("  DOOM  ");
  expect(games.map((game: { slug: string }) => game.slug)).toEqual(["doom-0", "doom-1", "doom-2", "doom-3", "doom-4", "doom-5"]);
  expect(Object.keys(games[0]).sort()).toEqual(["genre", "slug", "title"]);
  expect(searchGames).toHaveBeenCalledWith({ q: "doom", sort: "relevance" }, { includeTesting: false });
});
it("waits for two letters", async () => {
  searchGames.mockClear();
  expect((await ask("d")).games).toEqual([]);
  expect(searchGames).not.toHaveBeenCalled();
});
