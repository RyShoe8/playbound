import type { GameServer, ServerListResult } from "./types";

/** Activity totals allow partial counts. A Steam counter is never a joinable server. */
export function activityTotals(servers: readonly GameServer[]) {
  let steam = 0, counters = 0, players = 0;
  for (const row of servers) {
    const count = Number.isSafeInteger(row.players) && row.players! > 0 ? row.players! : 0;
    if (row.id?.startsWith("steam-concurrent:")) {
      counters++;
      steam += count;
    } else {
      players += count;
    }
  }
  return { players: counters ? steam : players, servers: servers.length - counters };
}

/** Steam concurrency overlaps hosted rooms; never add those populations. */
export function populationSummary(result: ServerListResult) {
  const steam = result.servers.filter(row => row.id.startsWith("steam-concurrent:"));
  const rows = steam.length ? steam : result.servers;
  const known = rows.every(row => typeof row.players === "number" && Number.isSafeInteger(row.players) && row.players >= 0);
  const available = result.supported && !result.error && known;
  return {
    playerCount: available ? rows.reduce((total, row) => total + row.players!, 0) : null,
    countLabel: steam.length ? "Playing on Steam" : "On listed servers",
    countSources: rows.map(row => ({ id: row.id, name: row.name })),
    updatedAt: result.updatedAt,
    countUnavailable: !available,
    serverCount: result.servers.filter(row => !row.id.startsWith("steam-concurrent:")).length,
  };
}
