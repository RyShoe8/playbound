import { expect, it } from "vitest";
import { rebornServers } from "./battlefield1943";
import { activityTotals } from "../populationSummary";

const room = { name: "Classic", region: "eu", players: 3, bots: 21, max_players: 24, map: "Wake Island", locked: false };
const feed = { state: "online", players_online: 6, servers: [room, room] };

it("counts Reborn humans once and does not advertise a direct join address", () => {
  const rows = rebornServers(feed);
  expect(activityTotals(rows)).toEqual({ players: 6, servers: 2 });
  expect(rows[0]).toMatchObject({ editionSlug: "reborn", port: 0, host: "", bots: 21 });
  expect(rows[0].id).not.toBe(rows[1].id);
});

it("distinguishes empty servers from a failed or incomplete reading", () => {
  expect(rebornServers({ ...feed, players_online: 0, servers: [] })).toEqual([]);
  expect(() => rebornServers({ ...feed, state: "offline" })).toThrow();
  expect(() => rebornServers({ ...feed, players_online: 4 })).toThrow();
});
