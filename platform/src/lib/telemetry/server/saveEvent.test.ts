import { beforeEach, describe, expect, it, vi } from "vitest";
import { maybeUpsertAutoBugFromTelemetry } from "@/lib/autoBugReport";

const updateOne = vi.fn();
const create = vi.fn();

it("server update receipts deduplicate telemetry and require successful bug persistence before acknowledgement", async () => {
  updateOne.mockResolvedValue({ acknowledged: true });
  const { saveEvent } = await import("./saveEvent");
  const input = { event: "community_server_update_failed", properties: { installationUpdateJobId: "a508e5fc-e88f-47aa-8536-549613054818", message: "Steam access denied" } };
  await saveEvent(input); await saveEvent(input);
  const calls = updateOne.mock.calls.slice(-2);
  expect(calls[0][0]._id).toMatch(/^[a-f0-9]{24}$/); expect(calls[0][0]).toEqual(calls[1][0]);
  vi.mocked(maybeUpsertAutoBugFromTelemetry).mockRejectedValueOnce(new Error("Bugs unavailable"));
  await expect(saveEvent(input)).rejects.toThrow("Bugs unavailable");
});

vi.mock("@/lib/db", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/models/TelemetryEvent", () => ({
  default: {
    updateOne: (...args: unknown[]) => updateOne(...args),
    create: (...args: unknown[]) => create(...args),
  },
}));
vi.mock("@/lib/autoBugReport", () => ({ maybeUpsertAutoBugFromTelemetry: vi.fn(async () => undefined) }));

describe("mod install telemetry receipts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateOne.mockResolvedValue({ acknowledged: true });
  });

  it("upserts one installation receipt and later attaches the linked account", async () => {
    const { saveEvent } = await import("./saveEvent");
    const properties = { modSlug: "sample-mod", installationId: "1bb3b216-69a8-448c-a64a-bccaa43ca6b1" };
    await saveEvent({ event: "mod_installed", properties, anonymousId: "anonymous" });
    await saveEvent({ event: "mod_installed", properties, userId: "user-1" });

    expect(create).not.toHaveBeenCalled();
    expect(updateOne).toHaveBeenCalledWith(
      { event: "mod_installed", "properties.installationId": properties.installationId },
      expect.objectContaining({ $setOnInsert: expect.objectContaining({ event: "mod_installed" }) }),
      { upsert: true }
    );
    expect(updateOne).toHaveBeenCalledWith(
      { event: "mod_installed", "properties.installationId": properties.installationId },
      { $set: { userId: "user-1" } }
    );
  });

  it("keeps legacy mod install events without a receipt", async () => {
    const { saveEvent } = await import("./saveEvent");
    await saveEvent({ event: "mod_installed", properties: { modSlug: "legacy-mod" } });
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("event time", () => {
  it("uses the server clock when the client clock is wrong", async () => {
    const { resolveEventTime } = await import("./saveEvent");
    const now = new Date("2026-10-10T12:00:00.000Z");
    expect(resolveEventTime(undefined, now).createdAt).toEqual(now);
    // Days in the past or hours in the future are skewed clocks, not real times.
    expect(resolveEventTime("2026-10-05T12:00:00.000Z", now)).toMatchObject({ createdAt: now, rejected: true });
    expect(resolveEventTime("2026-10-10T20:00:00.000Z", now)).toMatchObject({ createdAt: now, rejected: true });
    expect(resolveEventTime("not a date", now)).toMatchObject({ createdAt: now, rejected: true });
  });

  it("keeps a plausible client time for slightly delayed events", async () => {
    const { resolveEventTime } = await import("./saveEvent");
    const now = new Date("2026-10-10T12:00:00.000Z");
    const delayed = resolveEventTime("2026-10-10T11:58:00.000Z", now);
    expect(delayed.rejected).toBe(false);
    expect(delayed.createdAt.toISOString()).toBe("2026-10-10T11:58:00.000Z");
    // A stamp a minute ahead is clamped to receive time, never stored in the future.
    expect(resolveEventTime("2026-10-10T12:01:00.000Z", now).createdAt).toEqual(now);
  });
});

describe("ip truncation", () => {
  it("drops the host part of an address before storage", async () => {
    const { truncateIp } = await import("./saveEvent");
    expect(truncateIp("203.0.113.77")).toBe("203.0.113.0");
    expect(truncateIp("2001:db8:85a3:0:0:8a2e:370:7334")).toBe("2001:db8:85a3::");
    expect(truncateIp("2001:db8::1")).toBe("2001:db8::");
    expect(truncateIp("unknown")).toBeNull();
    expect(truncateIp(null)).toBeNull();
  });
});

it("keeps retries idempotent while retaining both phases and separate sessions",async()=>{
  vi.clearAllMocks();
  const { saveEvent } = await import("./saveEvent");
  const play = {anonymousId:"device-1", properties:{gameSlug:"test",gameplaySessionId:crypto.randomUUID()}};
  await saveEvent({...play,event:"edition_launched"});
  await saveEvent({...play,event:"game_ended"});
  await saveEvent({...play,event:"game_ended"});
  await saveEvent({...play,event:"game_ended",properties:{...play.properties,gameplaySessionId:crypto.randomUUID()}});
  const keys=updateOne.mock.calls.map(([filter])=>filter._id);
  expect(keys[1]).toEqual(keys[2]);
  expect(new Set(keys).size).toBe(3);
});

it("stores browser location, referrer and device only once while retaining event dimensions", async () => {
  const { saveEvent } = await import("./saveEvent");
  const url = "https://example.org/game", referrer = "https://example.org/";
  await saveEvent({ event: "page_view", userId: "server-user", properties: { url, referrer, path: "/game", deviceType: "mobile" } });
  expect(create).toHaveBeenLastCalledWith(expect.objectContaining({
    url, referrer, userId: "server-user", device: "mobile", properties: { path: "/game" },
  }));
});

it("counts an acknowledged launcher crash once across startup replay and offline retries", async () => {
  const { saveEvent } = await import("./saveEvent");
  vi.clearAllMocks();
  updateOne.mockResolvedValueOnce({ upsertedCount: 1 }).mockResolvedValueOnce({ upsertedCount: 0 });
  const properties = {
    source: "launcher", code: "SPAWN_UNKNOWN", platform: "win32", crashId: crypto.randomUUID(),
    diagnostics: { errno: -4094, frames: ["main.js:91:7"], activity: ["3s ago  play_requested game"],
      stack: "C:\\private", args: ["--secret"] },
  };
  await saveEvent({ event: "error", properties, sessionId: "first" });
  await saveEvent({ event: "error", properties, sessionId: "replay" });
  expect(updateOne.mock.calls[0][0]).toEqual(updateOne.mock.calls[1][0]);
  expect(create).not.toHaveBeenCalled();
  expect(maybeUpsertAutoBugFromTelemetry).toHaveBeenCalledTimes(1);
  const saved = updateOne.mock.calls[0][1].$setOnInsert.properties;
  expect(saved.platform).toBe("windows");
  expect(saved.diagnostics).toEqual({ errno: -4094, frames: ["main.js:91:7"], activity: ["3s ago  play_requested game"] });
  expect(JSON.stringify(saved)).not.toMatch(/private|secret/);
});

it("classifies legacy Windows spawn failures without collapsing independent failures", async () => {
  const { saveEvent } = await import("./saveEvent");
  vi.clearAllMocks();
  const input = { event: "error", properties: {
    source: "launcher", code: "UNKNOWN", message: "spawn UNKNOWN", platform: "win32",
  } };
  await saveEvent(input);
  await saveEvent(input);
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[0][0].properties).toMatchObject({ platform: "windows", code: "SPAWN_UNKNOWN" });
});
