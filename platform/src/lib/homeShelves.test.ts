import { describe, expect, it } from "vitest";
import type { Edition } from "./editionTypes";
import { newestByAudience, popularHomeEntries } from "./homeShelves";
import { recentlyInstalled } from "./recentHomeGames";
import { FREE_TIER } from "./access/tierMap";
import { games } from "./data/games";

describe("Home shelves", () => {
  it("keeps the newest eligible rows after a full batch for one paid Windows title", () => {
    const batch = (slug: string, count: number, day: number, platform = "Windows") => Array.from({length:count}, (_,i) => ({
      game:{...games[0],slug},item:{slug:slug+i, platforms:[platform], createdAt:new Date(Date.UTC(2026,11,day,0,i)).toISOString()},
    }));
    const rows = newestByAudience([...batch("old", 8, 3), ...batch("linux", 9, 12, "Linux"), ...batch("paid", 32, 23), ...batch("free", 12, 21)],
      {paid:{...FREE_TIER,tier:"VALUE"}});
    expect(rows[0].item.slug).toBe("paid31");
    expect(rows.filter(r=>r.game.slug === "free").map(r=>r.item.slug)).toEqual(["free11","free10","free9","free8","free7","free6","free5","free4"]);
    expect(rows.filter(r=>r.game.slug === "linux")).toHaveLength(8);
    expect(rows.some(r=>r.game.slug === "old")).toBe(false);
  });

  it("shows the title once for official plays and keeps independent edition rankings", () => {
    const game = games[0];
    const edition = { slug: "online", id: "online", installMethod: "official_download", visibility: "public", status: "active" } as Edition;
    expect(popularHomeEntries([
      {game, edition}, {game, edition: {...edition, slug: "official"}}, {game, edition: null},
      {game, edition: {...edition, slug:"retired", status: "archived"}},
    ])).toEqual([{game, edition}, {game, edition:null}]);
    expect(popularHomeEntries([{game, edition}])).toEqual([{game, edition}]);
  });

  it("reopens the last installed edition and skips uninstalled or duplicate games", () => {
    const recent = recentlyInstalled([
      {gameSlug:"a",editionSlug:"missing"}, {gameSlug:"a",editionSlug:"online"},
      {gameSlug:"a",editionSlug:"classic"}, {gameSlug:"b",editionSlug:null}, {gameSlug:"c",editionSlug:"official"},
    ],[
      {gameSlug:"a",installed:true,editionSlug:"classic",installedEditions:["online","classic"]},
      {gameSlug:"b",installed:false}, {gameSlug:"c",installed:true},
    ]);
    expect(recent).toEqual([{gameSlug:"a",editionSlug:"online"},{gameSlug:"c",editionSlug:null}]);
  });
});
