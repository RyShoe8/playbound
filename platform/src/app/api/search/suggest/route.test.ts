import { expect, it, vi } from "vitest";
const listGames = vi.hoisted(() => vi.fn());
vi.mock("@/lib/catalog", () => ({ listGames }));
import { GET } from "./route";

const ask = async (q: string) => (await GET(new Request("https://playbound.test/api/search/suggest?q=" + encodeURIComponent(q)))).json();

it("suggests at most six published games by name", async () => {
  listGames.mockResolvedValue(Array.from({ length: 9 }, (_, i) => ({ slug: "doom-" + i, title: "Doom " + i, aliases: [], tags: [], genres: ["FPS"], description: "long" })));
  const { games } = await ask("doom");
  expect(games).toHaveLength(6);
  expect(Object.keys(games[0]).sort()).toEqual(["genre", "slug", "title"]);
  expect(listGames).toHaveBeenCalledWith({ includeTesting: false });
});
it("waits for two letters", async () => {
  listGames.mockClear();
  expect((await ask("d")).games).toEqual([]);
  expect(listGames).not.toHaveBeenCalled();
});
