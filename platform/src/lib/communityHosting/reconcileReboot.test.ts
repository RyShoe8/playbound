import { beforeEach, expect, it, vi } from "vitest";
import { REBOOT_NOTICE } from "./rebootRecovery";
import { reconcileCommunityHosting } from "./reconcile";

const f = vi.hoisted(() => {
  const now = new Date("2026-12-29T22:30:02Z");
  const room = (i: number) => ({
    _id: "id" + i, gameSlug: "fixture" + i, profileKey: "fixture" + i + ":base",
    desiredState: "running", runtimeState: "running", host: "old", port: 1234,
    runtimeId: "old", playerCount: 3, manualPause: false, save: vi.fn(),
  });
  const query = (data: unknown) => ({
    select: () => ({ lean: async () => data }), sort: async () => data, lean: async () => data,
  });
  return {
    now, room, query, rows: [] as ReturnType<typeof room>[], jobs: {} as Record<string, unknown>,
    start: vi.fn(), log: vi.fn(), paid: vi.fn(),
  };
});
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/models/CommunityHostingConfig", () => ({ default: { findOne: () => f.query({
  enabled: true, node: { enabled: true, regionKey: "us" }, rotation: { idleMinutes: 20 },
  safety: { maxMetricsAgeSeconds: 120, maxCpuPercent: 90, maxRamPercent: 90, minFreeRamBytes: 1024 ** 3 },
  budget: { cpuCores: 32, ramBytes: 64 * 1024 ** 3 },
}) } }));
vi.mock("@/lib/models/CommunityHostingLease", () => ({ default: {
  findOneAndUpdate: async (_: unknown, change: { $set: unknown }) => change.$set, updateOne: vi.fn(),
} }));
vi.mock("@/lib/models/CapacityReservation", () => ({ default: { find: () => f.query([]) } }));
vi.mock("@/lib/models/AutomatedEventConfig", () => ({ default: { findOne: () => f.query(null) } }));
vi.mock("@/lib/models/PlatformEvent", () => ({ default: { find: () => f.query([]) } }));
vi.mock("@/lib/models/CommunityServerProfile", () => ({ default: { find: () => f.query(f.rows.map(s => ({
  key: s.profileKey, gameSlug: s.gameSlug, enabled: true, queryKind: "quake3", queryVerified: true,
}))) } }));
vi.mock("@/lib/models/CommunityServer", () => ({ default: {
  find: (filter: { $or?: unknown }) => filter.$or ? f.rows : f.query(f.rows),
  findOneAndUpdate: async ({slug}: {slug: string}, update: { $set: object }) => {
    const server = f.rows.find(r => slug === "pb-" + r.profileKey + "-us");
    if (!server) throw Error("Unexpected duplicate server");
    return Object.assign(server, update.$set);
  },
} }));
vi.mock("./loadRotationCatalog", () => ({ loadRotationCatalog: async () =>
  new Map(f.rows.map(s => [s.profileKey, { ready: true, recipeSlug: s.gameSlug }])) }));
vi.mock("./population", () => ({ recordPopulationReading: async () => {} }));
vi.mock("@/lib/dedicatedHosting/reconcile", () => ({ paidReservedEnvelope: f.paid }));
vi.mock("@/lib/telemetry/server/saveEvent", () => ({ saveEvent: f.log }));
vi.mock("@/lib/gameHost/client", () => ({
  fetchGameHostHealth: async () => ({ configured: false }),
  listManagedHostRooms: async () => ({ ok: true, rooms: [], jobs: f.jobs }),
  requestManagedHostRoom: f.start,
  fetchGameHostMetrics: async () => ({ ok: true, metrics: {
    collectedAt: f.now.toISOString(), cpu: { cores: 64, usagePercent: 1 },
    memory: { freeBytes: 96 * 1024 ** 3, totalBytes: 128 * 1024 ** 3 },
  } }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  f.rows = Array.from({length: 13}, (_, i) => f.room(i));
  f.jobs = Object.fromEntries(f.rows.map(s => [s._id, { status: "failed", error: REBOOT_NOTICE }]));
  f.start.mockResolvedValue({ status: "pending" });
  f.log.mockResolvedValue(undefined);
  f.paid.mockResolvedValue({ cpuCores: 0, ramBytes: 0 });
});

it("re-admits all 13 missing rooms in the same pass with their existing server IDs", async () => {
  const result = await reconcileCommunityHosting(f.now);
  expect(result.action).toBe("starting");
  expect(f.start).toHaveBeenCalledTimes(13);
  expect(f.start.mock.calls.map(([call]) => call.communityServerId).sort()).toEqual(f.rows.map(r => r._id).sort());
  const events = f.log.mock.calls.map(([e]) => e.event);
  expect(events.filter(e => e === "community_server_host_reboot")).toHaveLength(1);
  expect(events.filter(e => e === "community_server_recovery")).toHaveLength(13);
  expect(events).not.toContain("community_server_failed");
  for (const row of f.rows) expect(row).toMatchObject({ host: null, port: null, playerCount: null, runtimeState: "pending" });
});

it("respects paid capacity even after a host reboot", async () => {
  f.paid.mockResolvedValue({ cpuCores: 32, ramBytes: 64 * 1024 ** 3 });
  await reconcileCommunityHosting(f.now);
  expect(f.start).not.toHaveBeenCalled();
  expect(f.rows.every(r => r.desiredState === "stopped")).toBe(true);
});

it("schedules one start per game when multiple editions qualify", async () => {
  f.rows[4].gameSlug = f.rows[3].gameSlug;
  f.rows[4].profileKey = f.rows[3].gameSlug + ":edition";
  await reconcileCommunityHosting(f.now);
  expect(f.start).toHaveBeenCalledTimes(12);
  expect(f.start.mock.calls.filter(([call]) => call.gameSlug === f.rows[3].gameSlug)).toHaveLength(1);
});

it("respects operator pauses, pending jobs, and retry backoff while reporting genuine failures", async () => {
  f.rows[0].manualPause = true;
  f.jobs.id1 = {status: "recovering"};
  f.jobs.id2 = {status: "failed", error: "Failed to bind port"};
  f.start.mockResolvedValueOnce({status: "failed", error: "Could not start game"});
  await reconcileCommunityHosting(f.now);
  const ids = f.start.mock.calls.map(([call]) => call.communityServerId);
  for (const id of ["id0","id1","id2"]) expect(ids).not.toContain(id);
  expect(f.rows[2]).toMatchObject({ startFailures: 1 });
  expect(f.log.mock.calls.filter(([e]) => e.event === "community_server_failed")).toHaveLength(2);
});
