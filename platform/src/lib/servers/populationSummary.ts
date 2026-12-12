import type { ServerListResult } from "./types";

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
