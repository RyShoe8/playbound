import { afterEach, expect, it, vi } from "vitest";
import { fetchSteamConcurrentPlayers } from "./steam-concurrent";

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
