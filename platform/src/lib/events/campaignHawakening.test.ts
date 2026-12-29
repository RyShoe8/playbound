import { afterEach, expect, it, vi } from "vitest";
import { checkHawakeningHistory, lookupHawakening } from "./campaignHawakening.server";

const roster = ["red", "blue", "blue", "red"].map((team, i) => ({
  id: "seat" + i, account: "abcd1234-1111-4444-aaaa-10000000000" + i,
  side: team === "red" ? "0" : "1", team, bot: false,
}));
const b = { roster, attempt: "one", match: "A".repeat(32), map: "VS-Wreckage", build: "test",
  startedAfter: 100, endedBy: 500, goal: { objective: "siege" } };
const players = roster.map(p => ({ Guid: p.account, Team: Number(p.side), Callsign: "Private" }));
const row = { _id: b.match, GameModeID: 0, MapID: b.map, WinningTeam: 0,
  Players: players, createdAt: new Date(350).toISOString() };
const page = { items: [{ _id: "B".repeat(32), GameModeID: 1 }, row] };

afterEach(() => { vi.unstubAllGlobals(); });

it.each([["siege", 0], ["tdm", 2], ["missile-assault", 4]] as const)(
  "looks up a specific %s game without leaking pilot details", async (objective, GameModeID) => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ items: [page.items[0], { ...row, GameModeID }] }));
    vi.stubGlobal("fetch", fetch);
    const summary = await lookupHawakening({ ...b, goal: { objective } });
    expect(fetch).toHaveBeenCalledWith("https://hawakening.com/api/matches/" + roster[0].account + "?page=1&limit=20",
      expect.objectContaining({ redirect: "error", cache: "no-store" }));
    expect(summary).toEqual({ gameMode: objective, matchedPilots: 4, reportedWinner: "red", buildVerified: false,
      accountsVerified: false, attemptVerified: false, finishTimeVerified: false });
  });

it("rejects a missing or repeated match, other modes, draws and mixed rosters", () => {
  for (const items of [[], [row, row], ...[
    { WinningTeam: undefined }, { WinningTeam: 255 }, { GameModeID: 1 }, { GameModeID: 2 }, { GameModeID: 7 },
    { MapID: "elsewhere" }, { createdAt: new Date(700).toISOString() }, { Players: players.slice(1) },
    { Players: [...players, players[0]] }, { Players: [{ ...players[0], Team: 1 }, ...players.slice(1)] },
    { Players: [players[1], ...players.slice(1)] },
  ].map(patch => [{ ...row, ...patch }])])
    expect(() => checkHawakeningHistory(b, { items })).toThrow();
});

it("validates the reservation before lookup and fails closed if the provider is offline", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  for (const patch of [{ account: "../" }, { account: roster[2].account.toUpperCase() },
    { bot: true }, { id: roster[1].id }, { team: "third" }, { side: "255" }])
    await expect(lookupHawakening({ ...b, roster: [{ ...roster[0], ...patch }, ...roster.slice(1)] })).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  await expect(lookupHawakening(b)).rejects.toThrow("503");
});
