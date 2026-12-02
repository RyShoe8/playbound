import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose, { Schema } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import IndexMaintenance from "./models/IndexMaintenance";
import { indexSchemaHash, maintainIndexes } from "./indexMaintenance";

let mongo: MongoMemoryServer;
const base = mongoose.model("MaintenanceFixture", new Schema({ name: { type: String, index: true } }));
const extra = mongoose.model("MaintenanceExtra", new Schema({ other: { type: String, index: true } }));
const models = [base];
const now = new Date("2026-12-02T12:00:00Z");
const success = { checked: 1, missing: 0, created: 0, undeclared: [], failed: [], partial: false };
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "indexes-isolated" });
  await IndexMaintenance.init();
}, 120_000);
beforeEach(async () => { await IndexMaintenance.deleteMany({}); });
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

it("skips unchanged hourly scans, checks changed schemas promptly and checks drift daily", async () => {
  const check = vi.fn(async () => success);
  expect(await maintainIndexes(models, { now, check })).toEqual(success);
  expect(await maintainIndexes(models, { now: new Date(+now + 3600_000), check })).toEqual({ skipped: "unchanged" });
  await maintainIndexes([base, extra], { now: new Date(+now + 7200_000), check });
  expect(check).toHaveBeenCalledTimes(2);
  await maintainIndexes([base, extra], { now: new Date(+now + 26 * 3600_000), check });
  expect(check).toHaveBeenCalledTimes(3);
  expect(indexSchemaHash([extra, base])).toBe(indexSchemaHash([base, extra]));
});

it("allows only one full scan when cron calls overlap", async () => {
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  let started!: () => void;
  const active = new Promise<void>(resolve => { started = resolve; });
  const check = vi.fn(async () => { started(); await waiting; return success; });
  const first = maintainIndexes(models, { now, check });
  await active;
  try {
    const others = await Promise.all(Array.from({ length: 8 }, () => maintainIndexes(models, { now, check })));
    expect(others).toEqual(Array.from({ length: 8 }, () => ({ skipped: "running" })));
  } finally { release(); await first; }
  expect(check).toHaveBeenCalledTimes(1);
});

it("retries failures, partial checks, and an expired abandoned lease without declaring success", async () => {
  await expect(maintainIndexes(models, { now, check: async () => { throw new Error("temporary failure"); } })).rejects.toThrow("temporary failure");
  const partial = { ...success, partial: true };
  expect(await maintainIndexes(models, { now, check: async () => partial })).toEqual(partial);
  expect((await IndexMaintenance.findById("declared-indexes").lean())?.completedAt).toBeUndefined();
  const failed = { ...success, failed: [{ collection: "fixture", error: "cannot list indexes" }] };
  await maintainIndexes(models, { now, check: async () => failed });
  expect((await IndexMaintenance.findById("declared-indexes").lean())?.completedAt).toBeUndefined();
  await IndexMaintenance.updateOne({ _id: "declared-indexes" }, { $set: { owner: "abandoned", leaseUntil: new Date(+now - 1) } });
  expect(await maintainIndexes(models, { now, check: async () => success })).toEqual(success);
});
