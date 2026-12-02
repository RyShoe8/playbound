import { unstable_cache } from "next/cache";
import { telemetryWindowCounts } from "@/lib/telemetry/dailyCounts";

export async function computeEventNames(includeBots: boolean) {
  const now = new Date();
  const rows = await telemetryWindowCounts([
    { key: "events", from: new Date(now.getTime() - 90 * 86400_000), to: now },
  ], includeBots, now);
  return [...(rows.get("events") ?? [])].filter(([name]) => typeof name === "string" && name)
    .map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
}

export const loadEventNames = unstable_cache(computeEventNames, ["admin-analytics-event-names-v2"], { revalidate: 1800 });
