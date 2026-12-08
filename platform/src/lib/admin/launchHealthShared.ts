import { normalizeTelemetryPlatform } from "./failureRateShared";

export const EARLY_EXIT_CODES = ["EARLY_EXIT", "JAVA_EARLY_EXIT"] as const;
export type LaunchHealthCount = {
  _id: { slug: string; edition?: string; platform?: string; event: string; code?: string };
  count: number;
  latest: Date | string;
};
export type LaunchHealthRow = {
  slug: string; edition: string; platform: string;
  completed: number; failed: number; earlyExits: number; outcomes: number;
  endedSessions: number; shortSessions: number; shortSessionRate: number | null;
  earlyExitRate: number | null; failureRate: number | null;
  codes: { code: string; count: number }[];
  latest: string; lowSample: boolean;
};

/** Session durations are a separate signal, never additional failed launch outcomes. */
export function buildLaunchHealth(counts: LaunchHealthCount[]): LaunchHealthRow[] {
  const groups = new Map<string, LaunchHealthRow>();
  for (const { _id: id, count, latest } of counts) {
    if (!id?.slug || !["edition_launched", "launch_failed", "game_ended"].includes(id.event) || !Number.isFinite(count) || count <= 0) continue;
    if (id.event === "game_ended" && !["SHORT_SESSION", "SESSION"].includes(id.code || "")) continue;
    const edition = id.edition || "unknown";
    const platform = normalizeTelemetryPlatform(id.platform);
    const key = JSON.stringify([id.slug, edition, platform]);
    let row = groups.get(key);
    if (!row) {
      row = { slug: id.slug, edition, platform, completed: 0, failed: 0, earlyExits: 0, outcomes: 0, endedSessions: 0, shortSessions: 0, shortSessionRate: null, earlyExitRate: null, failureRate: null, codes: [], latest: "", lowSample: true };
      groups.set(key, row);
    }
    const timestamp = new Date(latest);
    if (!Number.isNaN(timestamp.getTime()) && timestamp.toISOString() > row.latest) row.latest = timestamp.toISOString();
    if (id.event === "game_ended") {
      row.endedSessions += count;
      if (id.code === "SHORT_SESSION") row.shortSessions += count;
    } else if (id.event === "edition_launched") row.completed += count;
    else {
      row.failed += count;
      const code = id.code || "UNKNOWN";
      const existing = row.codes.find(item => item.code === code);
      if (existing) existing.count += count;
      else row.codes.push({ code, count });
      if ((EARLY_EXIT_CODES as readonly string[]).includes(code)) row.earlyExits += count;
    }
  }
  for (const row of groups.values()) {
    row.outcomes = row.completed + row.failed;
    row.earlyExitRate = row.outcomes ? 100 * row.earlyExits / row.outcomes : null;
    row.failureRate = row.outcomes ? 100 * row.failed / row.outcomes : null;
    row.lowSample = row.outcomes < 10;
    row.shortSessionRate = row.endedSessions ? 100 * row.shortSessions / row.endedSessions : null;
    row.codes.sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  }
  // Volume first: a single unlucky launch should not outrank widespread trouble.
  return [...groups.values()].sort((a, b) => b.earlyExits - a.earlyExits || b.failed - a.failed || b.shortSessions - a.shortSessions || (b.earlyExitRate ?? 0) - (a.earlyExitRate ?? 0) || a.slug.localeCompare(b.slug));
}
