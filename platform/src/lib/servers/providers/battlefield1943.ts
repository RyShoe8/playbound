import { z } from "zod";
import type { GameServer } from "../types";

const count = z.number().int().nonnegative().safe();
const feed = z.object({
  state: z.literal("online"),
  players_online: count,
  servers: z.array(z.object({
    name: z.string().trim().min(1),
    region: z.string(),
    map: z.string().nullable(),
    players: count,
    bots: count,
    max_players: count,
    locked: z.boolean(),
  })),
});

export function rebornServers(data: unknown): GameServer[] {
  const { servers, players_online } = feed.parse(data);
  if (servers.reduce((sum, row) => sum + row.players, 0) !== players_online) {
    throw new Error("Reborn server counts do not match the online total");
  }
  // The public feed omits addresses. Select by name inside Reborn.
  const seen = new Map<string, number>();
  return servers.map(row => {
    const key = `bf1943:${row.region}:${row.name}`;
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    return {
      id: `${key}:${index}`, editionSlug: "reborn", name: row.name,
      host: "", port: 0, players: row.players, maxPlayers: row.max_players,
      bots: row.bots, map: row.map, gameType: "Reborn", location: null,
      protected: row.locked,
    };
  });
}

export async function fetchRebornServers(): Promise<GameServer[]> {
  const response = await fetch("https://bf1943.tekrantgaming.com/servers.json", {
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Reborn server list returned ${response.status}`);
  return rebornServers(await response.json());
}
