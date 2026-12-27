import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ aggregate: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/TelemetryEvent", () => ({ default: { aggregate: mocks.aggregate } }));
import type { Game } from "./data/types";
import type { Edition } from "./editionTypes";
import { weeklyRanks, resolvePopular } from "./weeklyPopular";
import { GAMEPLAY_ID, PLAY_END_MATCH } from "./admin/gameplayEvents";
const games = new Map([["game", {slug:"game", title:"Game"} as Game]]);
const editions = new Map([["game", [{slug:"base",name:"Base"},{slug:"mod",name:"Multiplayer"}] as Edition[]]]);
beforeEach(() => { mocks.aggregate.mockReset(); });
it("fills in with all-time playtime after the games played in the last 14 days", async () => {
  mocks.aggregate.mockResolvedValueOnce([{_id:{gameSlug:"recent",editionSlug:null},totalMs:5}])
    .mockResolvedValueOnce([
      {_id:{gameSlug:"classic",editionSlug:null},totalMs:900},
      {_id:{gameSlug:"recent",editionSlug:null},totalMs:50},
      {_id:{gameSlug:"recent",editionSlug:"mod"},totalMs:10},
    ]);
  expect(await weeklyRanks()).toEqual([
    {gameSlug:"recent",editionSlug:null}, {gameSlug:"classic",editionSlug:null}, {gameSlug:"recent",editionSlug:"mod"},
  ]);
  const allTime = mocks.aggregate.mock.calls[1][0][0].$match;
  expect(allTime.createdAt).toBeUndefined();
  expect(allTime.isBot).toEqual({$ne:true});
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
