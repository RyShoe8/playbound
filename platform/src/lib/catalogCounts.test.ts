import { describe, expect, it } from "vitest";
import {
  gameCountsBy,
  catalogMembers,
  countGames,
  countServerOptions,
} from "./catalogCounts";
import { forPackage, lineupCounts } from "./dedicatedHosting/publicLineup";
import {
  hostingCsv,
  hostingRows,
  included,
  type ArenaRow,
} from "./dedicatedHosting/hostingTable";
import type { MachineReadiness } from "./selfHosted/machineReadiness";

describe("catalog identity", () => {
  it("deduplicates by slug, keeps namesakes and omits absent references", () => {
    const games = [
      { slug: "a", title: "Game" },
      { slug: "b", title: "Game" },
    ];
    expect(countGames([...games, games[0], "a", "  "])).toBe(2);
    expect(catalogMembers(games, ["b", "hidden", "b", "a"])).toEqual([
      games[1],
      games[0],
    ]);
  });
  it("counts repeated tags and repeated records once per title", () => {
    const games = [
      { slug: "a", genres: ["Action", "Action"] },
      { slug: "a", genres: ["Action"] },
      { slug: "b", genres: ["Action", "Sports"] },
    ];
    expect([...gameCountsBy(games, (game) => game.genres)]).toEqual([
      ["Action", 2],
      ["Sports", 1],
    ]);
  });
  it("counts an edition-only game once, even across regions and packages", () => {
    const lineup = [
      {
        gameSlug: "ra",
        title: "RA",
        editions: ["test", "hd"],
        hasBase: false,
        options: [
          { slug: "test", name: "Test", min: 2, max: 8 },
          { slug: "hd", name: "HD", min: 6, max: 10 },
        ],
      },
      { gameSlug: "other", title: "Other", editions: [], hasBase: true },
    ];
    expect(lineupCounts([...lineup, ...lineup])).toEqual({
      gameCount: 2,
      editionCount: 2,
      serverChoiceCount: 3,
    });
    expect(lineupCounts(forPackage(lineup, 4))).toEqual({
      gameCount: 2,
      editionCount: 1,
      serverChoiceCount: 2,
    });
  });
  it("joins machines to exact editions without granting rentals or inflating game totals", () => {
    const arena = {
      key: "ra:base",
      slug: "ra",
      title: "=formula",
      name: "Base game",
      ready: true,
      verified: true,
      published: true,
      rental: true,
      visible: true,
      eligible: true,
      availability: "available",
      minimum: "pro",
      coverage: ["basic", "pro", "extreme"],
    } as ArenaRow;
    const machines = [
      { key: "ra:hd", title: "HD" },
      { key: "ra:base", title: "RA" },
    ] as MachineReadiness["rows"];
    const rows = hostingRows([arena], machines);
    expect(rows.map((r) => r.key)).toEqual(["ra:base", "ra:hd"]);
    expect(countServerOptions(rows)).toEqual({
      gameCount: 1,
      editionCount: 1,
      serverChoiceCount: 2,
    });
    expect(rows[1].arena).toBeUndefined();
    expect(included(arena, "basic")).toBe(false);
    expect(included(arena, "extreme")).toBe(true);
    expect(included({ ...arena, availability: "existing" }, "extreme")).toBe(
      false,
    );
    expect(included({ ...arena, eligible: false }, "pro")).toBe(false);
    expect(hostingCsv(rows, [])).toContain("'=formula");
  });
});
