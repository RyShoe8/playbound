import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { PLATFORM_EXPR } from "./failureRates";
import { buildLaunchHealth, type LaunchHealthCount, type LaunchHealthRow } from "./launchHealthShared";

export async function getLaunchHealth({ days = 7, gameSlug = "" }: { days?: number; gameSlug?: string } = {}): Promise<{ rows: LaunchHealthRow[]; unavailable: boolean }> {
  const windowDays = [1, 7, 30].includes(days) ? days : 7;
  try {
    await dbConnect();
    const now = new Date();
    const counts = await TelemetryEvent.aggregate<LaunchHealthCount>([
      { $match: {
        $or: [
          { event: { $in: ["edition_launched", "launch_failed"] } },
          { event: "game_ended", "properties.durationMs": { $type: "number", $gte: 0 }, "properties.incomplete": { $ne: true } },
        ],
        createdAt: { $gte: new Date(now.getTime() - windowDays * 86400000), $lte: now },
        isBot: { $ne: true },
        "properties.gameSlug": gameSlug || { $type: "string", $ne: "" },
      } },
      { $group: {
        _id: { slug: "$properties.gameSlug", edition: "$properties.editionSlug", platform: PLATFORM_EXPR, event: "$event", code: {
          $cond: [{ $eq: ["$event", "game_ended"] }, { $cond: [{ $lt: ["$properties.durationMs", 60000] }, "SHORT_SESSION", "SESSION"] }, "$properties.code"],
        } },
        count: { $sum: 1 }, latest: { $max: "$createdAt" },
      } },
    ]).option({ maxTimeMS: 10000 });
    return { rows: buildLaunchHealth(counts), unavailable: false };
  } catch (error) {
    console.error("getLaunchHealth failed:", error);
    return { rows: [], unavailable: true };
  }
}
