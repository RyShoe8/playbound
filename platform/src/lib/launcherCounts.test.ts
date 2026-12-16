import { expect, it } from "vitest";
import { launcherCountPipeline, mergeLauncherCounts } from "./launcherCounts";
import { STALE_AFTER_MS } from "./presence/types";

it("counts only fresh launcher gameplay grouped by game without account IDs", () => {
  const now = Date.now();
  expect(launcherCountPipeline(now)).toEqual([
    { $match: { status: "playing", platform: "launcher", currentGameId: { $type: "string", $ne: "" },
      lastHeartbeat: { $gt: new Date(now - STALE_AFTER_MS), $lte: new Date(now) } } },
    { $group: { _id: "$currentGameId", players: { $sum: 1 } } },
  ]);
});

it("keeps longer sessions visible without adding overlapping launch events", () => {
  const counts = new Map([["a", 3], ["b", 1]]);
  expect([...mergeLauncherCounts(counts, [{ _id: "a", players: 2 }, { _id: "b", players: 4 }, { _id: "c", players: 1 }])])
    .toEqual([["a", 3], ["b", 4], ["c", 1]]);
});
