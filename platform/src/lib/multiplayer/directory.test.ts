import { describe, expect, it } from "vitest";
import { launcherBrowserFields } from "@/lib/servers/browserGames";
import type { GameServer } from "@/lib/servers/types";
import { directoryPage } from "./directory";

describe("launcher and server index parity", () => {
  it.each(["arma-cold-war-assault-remastered", "counter-strike-2", "counter-strike-source",
    "medal-of-honor-allied-assault", "old-school-runescape", "space-station-14"])("%s has a directory", slug => {
    expect(launcherBrowserFields(slug)).toEqual({multiplayer:true, hasServerBrowser:true});
  });
  it.each(["firestorm","goldeneye-source","hypersomnia","openhv","red-eclipse",
    "everquest","hawken-hawkening","opents","triplea"])("%s has no pickable public directory", slug => {
    expect(launcherBrowserFields(slug)).toEqual({multiplayer:false, hasServerBrowser:false});
  });
});

const now = Date.UTC(2026,1,2);
const slug = "battle-for-wesnoth";
const games = [{slug, title:"Wesnoth", editions:["visible"]}];
const row: GameServer = {
  id:"wesnoth:1", host:"private.example", port:1234, players:2, maxPlayers:4,
  map:null, name:"Same", location:null, gameType:null, protected:false,
};
const second = {...row,id:"wesnoth:2"};

it("routes untagged TES3MP protocol listings to their visible edition only", () => {
  const game = { slug: "morrowind", title: "Morrowind", editions: ["tes3mp"] };
  const entry = { ...row, id: "tes3mp:example.org:25565" };
  const snapshot = { slug: game.slug, servers: [entry], okAt: new Date(now) };
  expect(directoryPage([game], [snapshot], now)?.items[0].edition).toBe("tes3mp");
  expect(directoryPage([{ ...game, editions: [] }], [snapshot], now)?.items).toEqual([]);
  const explicit = { ...snapshot, servers: [{ ...entry, editionSlug: "private" }] };
  expect(directoryPage([game], [explicit], now)?.items).toEqual([]);
});
const page = (servers: GameServer[], cursor?: string, limit?:number) =>
  directoryPage(games,[{slug,servers,okAt:new Date(now)}],now,cursor,limit);

it("keeps native matches distinct and addresses private, and ignores feed ordering", () => {
  const result = page([row,second,row])!;
  expect(result.total).toBe(2);
  expect(result).toEqual(page([second,row]));
  expect(JSON.stringify(result)).not.toContain(row.host);
  const first = page([row, second],undefined,1)!;
  expect(page([second,row],first.cursor)?.items).toEqual(result.items.slice(1));
  expect(page([second],first.cursor)).toBeNull();
});
it("removes hidden editions, locked, full, aggregate, closed and other games", () => {
  const rows = [{protected:true},{players:4},{gameSlug:"other"},{editionSlug:"hidden"},
    {gameType:"steam-concurrent"},{acceptingPlayers:false},{id:"wesnoth:lobby"}];
  for (const patch of rows) expect(page([{...row,...patch}])?.items).toEqual([]);
  expect(page([{...row,players:null}])?.items[0].occupied).toBeNull();
  expect(directoryPage([], [{slug,servers:[row],okAt:new Date(now)}], now)?.total).toBe(0);
});
it("does not report a missing or failed provider as an empty live feed", () => {
  const snapshot = {slug, servers:[row], okAt:new Date(now)};
  expect(directoryPage(games, [], now)?.sources.unavailable).toBe(1);
  expect(directoryPage(games, [snapshot], now+600000)?.sources.stale).toBe(1);
  expect(directoryPage(games, [{...snapshot,error:"offline"}], now)?.sources.stale).toBe(1);
  expect(page([])?.sources.fresh).toBe(1);
});
