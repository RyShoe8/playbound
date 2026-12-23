import { describe, expect, it } from "vitest";
import { activityTotals, editionPopulation, populationSummary } from "./populationSummary";
import type { GameServer, ServerListResult } from "./types";

const row = (id: string, players: number | null) => ({ id, players, name: id } as GameServer);
const summary = (servers: GameServer[], extra: Partial<ServerListResult> = {}) => populationSummary({
  supported: true, servers, updatedAt: "2026-12-12T00:00:00.000Z", ...extra,
});

describe("public population summary", () => {
  it("attributes only counted players to a tagged edition, once per server", () => {
    expect(editionPopulation([
      { ...row("one", 6), editionSlug: "red-alert", gameType: "ra" },
      { ...row("two", 4), gameType: "red-alert" },
      { ...row("three", 2), editionSlug: "d2k" },
      { ...row("steam-concurrent:1", 400), editionSlug: "red-alert" },
      { ...row("unknown", null), editionSlug: "d2k" },
      { ...row("invalid", -1), gameType: "ra" },
      row("untagged", 12),
    ])).toEqual({ "red-alert": 10, d2k: 2 });
  });

  it("uses the same population for cached and uncached stats and counts only real servers", () => {
    expect(activityTotals([row("steam-concurrent:1", 20), row("hosted", 3)])).toEqual({players: 20, servers: 1});
    expect(activityTotals([row("steam-concurrent:2", 0)])).toEqual({players: 0, servers: 0});
    expect(activityTotals([row("a", null), row("b", 5)])).toEqual({players: 5, servers: 2});
  });
  it("does not add overlapping hosted rooms to Steam concurrency", () => {
    const value = summary([row("steam-concurrent:630", 20), row("hosted-room", 3)]);
    expect(value.playerCount).toBe(20);
    expect(value.serverCount).toBe(1);
    expect(value.countLabel).toBe("Playing on Steam");
  });
  it("keeps unsupported, failed and missing populations unknown", () => {
    expect(summary([], { supported: false }).playerCount).toBeNull();
    expect(summary([row("old", 20)], { error: "upstream timeout" }).playerCount).toBeNull();
    expect(summary([row("unknown", null)]).playerCount).toBeNull();
  });
  it("preserves a successful zero and sums reported server populations", () => {
    expect(summary([row("empty", 0)]).playerCount).toBe(0);
    expect(summary([row("a", 2), row("b", 4)]).playerCount).toBe(6);
  });
});
