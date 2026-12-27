import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ aggregate: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/TelemetryEvent", () => ({ default: { aggregate: mocks.aggregate } }));
import type { Game } from "./data/types";
import type { Edition } from "./editionTypes";
import { weeklyRanks, resolvePopular } from "./weeklyPopular";
import { GAMEPLAY_ID, PLAY_END_MATCH, PLAY_START_MATCH } from "./admin/gameplayEvents";
const games = new Map([["game", {slug:"game", title:"Game"} as Game]]);
const editions = new Map([["game", [{slug:"base",name:"Base"},{slug:"mod",name:"Multiplayer"}] as Edition[]]]);
beforeEach(() => { mocks.aggregate.mockReset(); });
it("lists games known only by their launches after those with playtime, within the same 14 days", async () => {
  mocks.aggregate.mockResolvedValueOnce([{_id:{gameSlug:"timed",editionSlug:null},totalMs:5}])
    .mockResolvedValueOnce([
      {_id:{gameSlug:"started",editionSlug:null},launches:9},
      {_id:{gameSlug:"timed",editionSlug:null},launches:3},
      {_id:{gameSlug:"timed",editionSlug:"mod"},launches:1},
    ]);
  expect(await weeklyRanks()).toEqual([
    {gameSlug:"timed",editionSlug:null}, {gameSlug:"started",editionSlug:null}, {gameSlug:"timed",editionSlug:"mod"},
  ]);
  const match = mocks.aggregate.mock.calls[1][0][0].$match;
  expect(match.$or).toEqual(PLAY_START_MATCH.$or);
  expect(match.isBot).toEqual({$ne:true});
  expect(Math.abs(Date.now() - match.createdAt.$gte.getTime() - 14 * 86400000)).toBeLessThan(1000);
});
it("keeps base game play reported as official and play under a renamed edition slug", () => {
  const holocure = {slug:"holocure", title:"HoloCure"} as Game;
  const mod = {slug:"multiplayer-mod", name:"Multiplayer"} as Edition;
  expect(resolvePopular([
    {gameSlug:"holocure",editionSlug:"official"}, {gameSlug:"holocure",editionSlug:"playbound"}, {gameSlug:"holocure",editionSlug:"retired"},
  ], new Map([["holocure", holocure]]), new Map([["holocure", [mod]]]))).toEqual([{game:holocure,edition:null},{game:holocure,edition:mod}]);
});
it("offers more games than Home shows, so filtered shelves can still fill", () => {
  const many = Array.from({length:80}, (_, i) => ({slug:"g" + i, title:"G" + i} as Game));
  const rows = resolvePopular(many.map(game => ({gameSlug:game.slug, editionSlug:null})), new Map(many.map(game => [game.slug, game])), new Map());
  expect(rows).toHaveLength(60);
  expect(rows[0].game.slug).toBe("g0");
});
it("keeps two editions of one game independently ranked and retains unattributed legacy play", async () => {
  mocks.aggregate.mockResolvedValueOnce([
    {_id:{gameSlug:"game",editionSlug:"mod"},totalMs:300},
    {_id:{gameSlug:"game",editionSlug:"base"},totalMs:200},
    {_id:{gameSlug:"game",editionSlug:null},totalMs:100},
    {_id:{gameSlug:"game",editionSlug:"retired"},totalMs:50},
    {_id:{gameSlug:"hidden",editionSlug:null},totalMs:40},
  ]).mockResolvedValueOnce([]);
  const ranks = await weeklyRanks();
  expect(ranks[0]).toEqual({gameSlug:"game",editionSlug:"mod"});
  expect(resolvePopular(ranks, games, editions).map(row => row.edition?.slug || null)).toEqual(["mod","base",null]);
  expect(resolvePopular(ranks, games, new Map())).toEqual([{game:games.get("game"), edition:null}]);
  expect(resolvePopular(ranks, new Map(), editions)).toEqual([]);
  const pipeline = mocks.aggregate.mock.calls[0][0];
  expect(pipeline[1].$group._id).toEqual(GAMEPLAY_ID);
  expect(pipeline[0].$match.$or).toEqual(PLAY_END_MATCH.$or);
  expect(pipeline[0].$match.isBot).toEqual({$ne:true});
  expect(Math.abs(Date.now() - pipeline[0].$match.createdAt.$gte.getTime() - 14 * 86400000)).toBeLessThan(1000);
});
