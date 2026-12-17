import { afterEach, expect, it, vi } from "vitest";
import { activityTotals } from "../populationSummary";
import { fetchSteamConcurrentPlayers, fetchSupremeCommanderGoldPlayers } from "./steam-concurrent";

afterEach(() => vi.unstubAllGlobals());

it.each([{}, { result: 2, player_count: 0 }, { result: 1 },
  { result: 1, player_count: null }, { result: 1, player_count: "12" },
  { result: 1, player_count: -1 }, { result: 1, player_count: 1.5 }])(
  "does not turn an unavailable count into an empty population: %j", async response => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ response })));
    await expect(fetchSteamConcurrentPlayers(730)).rejects.toThrow(/count/);
  });

it.each([0, 42])("preserves a successful count of %i and its Steam scope", async players => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ response: { result: 1, player_count: players } })));
  const rows = await fetchSteamConcurrentPlayers(730, { label: "Counter-Strike 2" });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ players, id: "steam-concurrent:730", gameType: "steam-concurrent" });
  expect(rows[0].name).toContain("Steam players only");
});

it("rejects upstream failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("rate limited", { status: 429 })));
  await expect(fetchSteamConcurrentPlayers(730)).rejects.toThrow("429");
});

it("counts both Gold games without inventing joinable servers", async () => {
  const counts = new Map([["9350", 6], ["9420", 17]]);
  vi.stubGlobal("fetch", async (url: string) => Response.json({
    response: { result: 1, player_count: counts.get(new URL(url).searchParams.get("appid")!) },
  }));
  const rows = await fetchSupremeCommanderGoldPlayers();
  expect(rows.map(r => r.id)).toEqual(["steam-concurrent:9350", "steam-concurrent:9420"]);
  expect(activityTotals(rows)).toEqual({ players: 23, servers: 0 });
});

it("rejects a partial Gold count", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ response: { result: 1, player_count: 2 } }))
    .mockResolvedValueOnce(new Response(null, { status: 503 })));
  await expect(fetchSupremeCommanderGoldPlayers()).rejects.toThrow("503");
});
