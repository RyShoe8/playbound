import { STALE_AFTER_MS } from "./presence/types";

// Presence has one row per account. Views, installs and stale heartbeats
// must never be counted as gameplay. No identity leaves the aggregation.
export function launcherCountPipeline(now: number) {
  return [
    { $match: {
      status: "playing", platform: "launcher",
      lastHeartbeat: { $gt: new Date(now - STALE_AFTER_MS), $lte: new Date(now) },
      currentGameId: { $type: "string", $ne: "" },
    } },
    { $group: { _id: "$currentGameId", players: { $sum: 1 } } },
  ];
}

// Launch telemetry and presence overlap. Treat fresh launcher activity
// as a lower bound, never add the two estimates together.
export function mergeLauncherCounts(counts: Map<string, number>, rows: { _id: string; players: number }[]) {
  for (const { _id, players } of rows) {
    if (players > (counts.get(_id) ?? 0)) counts.set(_id, players);
  }
  return counts;
}
