import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  find: vi.fn(),
  editions: vi.fn(),
  updateOne: vi.fn(),
  record: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
vi.mock("@/lib/models/Edition", () => ({ default: { find: mocks.editions } }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { find: mocks.find } }));
vi.mock("@/lib/models/CommunityServerProfile", () => ({ default: { updateOne: mocks.updateOne } }));
vi.mock("@/lib/communityHosting/samples", () => ({ recordResourceSample: mocks.record }));

import { recordSpawnTestSamples } from "./spawnTestSamples";

describe("persisting spawn-test readings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.find.mockReturnValue({ select: () => ({ lean: async () => [{ slug: "factorio" }] }) });
    mocks.updateOne.mockResolvedValue({ upsertedCount: 1 });
    mocks.record.mockResolvedValue(true);
  });

  it("creates only a disabled operational profile and records its startup sample", async () => {
    const count = await recordSpawnTestSamples({ ok: true, gameSlug: "factorio", resources: {
      rssBytes: 100_000_000, cpuCores: 0.4, sampleIntervalMs: 1500,
    } }, "factorio");
    expect(count).toBe(1);
    expect(mocks.updateOne).toHaveBeenCalledWith({ key: "factorio:base" }, {
      $setOnInsert: expect.objectContaining({
        gameSlug: "factorio", recipeSlug: "factorio", enabled: false,
        rotationEligible: false, verification: "testing", queryVerified: false, joinVerified: false,
      }),
    }, { upsert: true, runValidators: true, setDefaultsOnInsert: true });
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({
      profileKey: "factorio:base", players: null, phase: "startup", source: "audit",
      cpuCores: 0.4, ramBytes: 100_000_000,
    }));
  });

  it("uses the exact active catalog edition without granting access or modifying the base", async () => {
    mocks.find.mockReturnValue({ select: () => ({ lean: async () => [{ slug: "battlefield-1943" }] }) });
    const probe = { ok: true, gameSlug: "battlefield-1943-reborn", resources: { rssBytes: 356789, cpuCores: 0 } };
    mocks.editions.mockReturnValue({ select: () => ({ lean: async () => [] }) });
    expect(await recordSpawnTestSamples(probe, probe.gameSlug)).toBe(0);
    expect(mocks.editions).toHaveBeenCalledWith({
      $or: [{ gameSlug: "battlefield-1943", slug: "reborn" }], status: "active", suppressesSeed: { $ne: true },
    });
    expect(mocks.updateOne).not.toHaveBeenCalled();
    mocks.editions.mockReturnValue({ select: () => ({ lean: async () => [{ gameSlug: "battlefield-1943", slug: "reborn" }] }) });
    expect(await recordSpawnTestSamples(probe, probe.gameSlug)).toBe(1);
    expect(mocks.updateOne.mock.calls[0][1].$setOnInsert).toMatchObject({
      gameSlug: "battlefield-1943", key: "battlefield-1943:reborn", editionSlug: "reborn",
      recipeSlug: probe.gameSlug, enabled: false, rotationEligible: false,
    });
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ profileKey: "battlefield-1943:reborn" }));
  });

  it("does not create a profile for a slug absent from the live catalog", async () => {
    mocks.find.mockReturnValue({ select: () => ({ lean: async () => [] }) });
    expect(await recordSpawnTestSamples({ ok: true, gameSlug: "factorio", resources: {
      rssBytes: 100_000_000, cpuCores: 0.4,
    } }, "factorio")).toBe(0);
    expect(mocks.updateOne).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });
});
