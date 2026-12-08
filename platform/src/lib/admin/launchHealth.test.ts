import { describe, expect, it, vi } from "vitest";
import { buildLaunchHealth, type LaunchHealthCount } from "./launchHealthShared";

const row = (event: string, count: number, code = "", slug = "game", edition = "official", platform = "win32"): LaunchHealthCount => ({
  _id: { slug, edition, platform, event, code }, count, latest: "2026-12-04T00:00:00Z",
});

describe("launch health ranking", () => {
  it("keeps short sessions separate from crashes and launch denominators", () => {
    const [game] = buildLaunchHealth([row("edition_launched", 10), row("launch_failed", 2, "EARLY_EXIT"), row("game_ended", 3, "SHORT_SESSION"), row("game_ended", 7, "SESSION"), row("game_ended", 8)]);
    expect(game).toMatchObject({ outcomes: 12, failed: 2, earlyExits: 2, endedSessions: 10, shortSessions: 3, shortSessionRate: 30 });
    expect(game.codes).toEqual([{ code: "EARLY_EXIT", count: 2 }]);
  });

  it("handles sessions started before the reporting window without inventing launch outcomes", () => {
    const [game] = buildLaunchHealth([row("game_ended", 1, "SHORT_SESSION")]);
    expect(game).toMatchObject({ outcomes: 0, failureRate: null, shortSessionRate: 100 });
  });
  it("uses finished outcomes once, without counting attempts or sessions", () => {
    const [game] = buildLaunchHealth([row("edition_launched", 8), row("launch_failed", 1, "EARLY_EXIT"), row("launch_failed", 1, "JAVA_MISSING"), row("launch_attempted", 10), row("session_started", 8)]);
    expect(game).toMatchObject({ outcomes: 10, failed: 2, earlyExits: 1, earlyExitRate: 10, failureRate: 20, lowSample: false });
  });

  it("does not call handoffs or missing-data failures crashes", () => {
    const [game] = buildLaunchHealth([row("launch_failed", 1, "STEAM_HANDOFF_TIMEOUT"), row("launch_failed", 1, "MORROWIND_DATA_MISSING"), row("launch_failed", 1, "JAVA_EARLY_EXIT")]);
    expect(game.earlyExits).toBe(1);
    expect(game.failed).toBe(3);
    expect(game.lowSample).toBe(true);
  });

  it("normalizes OS aliases but keeps editions and platforms separate", () => {
    const results = buildLaunchHealth([row("edition_launched", 2), row("launch_failed", 1, "EARLY_EXIT", "game", "official", "Windows"), row("edition_launched", 4, "", "game", "modded"), row("edition_launched", 5, "", "game", "official", "darwin")]);
    expect(results).toHaveLength(3);
    expect(results[0]).toMatchObject({ platform: "Windows", edition: "official", outcomes: 3 });
    expect(results.find(item => item.platform === "macOS")?.outcomes).toBe(5);
  });

  it("prioritizes widespread early exits over a one-launch 100% rate", () => {
    const results = buildLaunchHealth([row("launch_failed", 1, "EARLY_EXIT", "rare"), row("launch_failed", 5, "EARLY_EXIT", "popular"), row("edition_launched", 95, "", "popular")]);
    expect(results.map(item => item.slug)).toEqual(["popular", "rare"]);
    expect(results[0].earlyExitRate).toBe(5);
    expect(buildLaunchHealth([])).toEqual([]);
  });
});

const mocks = vi.hoisted(() => ({ connect: vi.fn(), aggregate: vi.fn(), option: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
vi.mock("@/lib/models/TelemetryEvent", () => ({ default: { aggregate: mocks.aggregate } }));
vi.mock("./failureRates", () => ({ PLATFORM_EXPR: "$os" }));
import { getLaunchHealth } from "./launchHealth";

it("scopes the query, bounds its time window, and distinguishes unavailable telemetry", async () => {
  mocks.connect.mockResolvedValue(undefined);
  mocks.aggregate.mockReturnValue({ option: mocks.option });
  mocks.option.mockResolvedValue([]);
  expect(await getLaunchHealth({ days: 1, gameSlug: "game" })).toEqual({ rows: [], unavailable: false });
  const match = mocks.aggregate.mock.calls[0][0][0].$match;
  expect(match["properties.gameSlug"]).toBe("game");
  expect(match.createdAt.$lte.getTime() - match.createdAt.$gte.getTime()).toBe(86400000);
  expect(match.$or).toEqual([
    { event: { $in: ["edition_launched", "launch_failed"] } },
    { event: "game_ended", "properties.durationMs": { $type: "number", $gte: 0 }, "properties.incomplete": { $ne: true } },
  ]);
  const group = mocks.aggregate.mock.calls[0][0][1].$group;
  expect(group._id.code.$cond[1].$cond[0]).toEqual({ $lt: ["$properties.durationMs", 60000] });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.option.mockRejectedValue(new Error("offline"));
  expect(await getLaunchHealth()).toEqual({ rows: [], unavailable: true });
  log.mockRestore();
});
