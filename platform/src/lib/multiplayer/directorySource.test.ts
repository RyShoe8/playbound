import { beforeEach, expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import { readDirectory } from "./directorySource";
import { loadSnapshot } from "@/lib/servers/snapshot";

const db = vi.hoisted(() => ({ find: vi.fn(), findOne: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/ServerListSnapshot", () => ({ default: db }));
vi.mock("./partyEditions.server", () => ({ partyEditionsForGames: async () => new Map() }));

const game = { slug: "battle-for-wesnoth", title: "Wesnoth" } as Game;
const row = { slug: game.slug, servers: [], okAt: new Date() };
beforeEach(() => {
  db.find.mockReset().mockReturnValue({ select: () => ({ lean: async () => [row] }) });
  db.findOne.mockReset().mockReturnValue({ lean: async () => row });
});

it("shares a single game's snapshot with the server browser without fetching the directory", async () => {
  const [page, snapshot] = await Promise.all([readDirectory([game]), loadSnapshot(game.slug)]);
  expect(snapshot).toBe(row);
  expect(page?.sources.fresh).toBe(1);
  expect(db.findOne).toHaveBeenCalledExactlyOnceWith({ slug: game.slug });
  expect(db.find).not.toHaveBeenCalled();
});

it("avoids reads for an empty directory and preserves batching for multiple games", async () => {
  expect((await readDirectory([]))?.total).toBe(0);
  expect(db.find).not.toHaveBeenCalled();
  const page = await readDirectory([game, { ...game, slug: "counter-strike-2" }]);
  expect(page?.sources).toEqual({ fresh: 1, stale: 0, unavailable: 1 });
  expect(db.find).toHaveBeenCalledTimes(1);
  expect(db.findOne).not.toHaveBeenCalled();
});
