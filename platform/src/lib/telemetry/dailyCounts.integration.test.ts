import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import TelemetryDaySummary from "@/lib/models/TelemetryDaySummary";
import { refreshTelemetryDaySummaries, telemetryWindowCounts, type CountWindow } from "./dailyCounts";
import { zonedDateStart, zonedDateEndExclusive } from "@/lib/admin/zonedTime";

vi.mock("@/lib/db", () => ({ default: async () => undefined }));
let mongo: MongoMemoryServer;
const now = new Date("2026-11-10T12:37:19Z");
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "telemetry-rollup-isolated", monitorCommands: true });
  await TelemetryDaySummary.init();
}, 120_000);
beforeEach(async () => {
  await TelemetryEvent.deleteMany({}); await TelemetryDaySummary.deleteMany({});
  await TelemetryEvent.collection.insertMany(Array.from({ length: 500 }, (_, i) => ({
    event: i % 3 ? "page_view" : "game_started",
    createdAt: new Date(Date.UTC(2026, 9, 29) + i * 37 * 60_000),
    ...(i % 5 ? { isBot: i % 7 === 0 } : {}),
  })));
});
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

async function compare(windows: CountWindow[], bots: boolean) {
  const actual = await telemetryWindowCounts(windows, bots, now);
  for (const window of windows) {
    const raw = await TelemetryEvent.aggregate<{ _id: string; count: number }>([
      { $match: { createdAt: { $gte: window.from, $lt: window.to }, ...(bots ? {} : { isBot: { $ne: true } }) } },
      { $group: { _id: "$event", count: { $sum: 1 } } },
    ]);
    expect(Object.fromEntries(actual.get(window.key)!)).toEqual(Object.fromEntries(raw.map(r => [r._id, r.count])));
  }
}

it.each([false, true])("preserves exact counts across DST, fractional zones, and rolling ranges (bots=%s)", async bots => {
  const windows = ["America/Chicago", "Asia/Kathmandu", "Australia/Adelaide"].flatMap(zone =>
    ["2026-10-31", "2026-11-01", "2026-11-02"].map(date => ({
      key: `${zone}/${date}`, from: zonedDateStart(date, zone)!, to: zonedDateEndExclusive(date, zone)!,
    })));
  windows.push({ key: "rolling", from: new Date("2026-10-29T12:37:18.901Z"), to: now });
  await compare(windows, bots); // Pre-bootstrap raw fallback.
  const rawCount = await TelemetryEvent.countDocuments({});
  expect((await refreshTelemetryDaySummaries(now)).daysBuilt).toBeGreaterThan(0);
  await compare(windows, bots);
  expect(await refreshTelemetryDaySummaries(now)).toEqual({ daysBuilt: 0 });
  expect(await TelemetryEvent.countDocuments({})).toBe(rawCount);
  await TelemetryDaySummary.deleteOne({ _id: new Date("2026-11-01T00:00:00Z") });
  await compare(windows, bots); // Interrupted bootstrap / missing day.
});

it("keeps recent late arrivals live and excludes future records", async () => {
  await refreshTelemetryDaySummaries(now);
  await TelemetryEvent.collection.insertMany([
    { event: "late_install", createdAt: new Date("2026-11-09T23:00:00Z") },
    { event: "future", createdAt: new Date("2026-11-11T00:00:00Z") },
  ]);
  await compare([{ key: "all", from: new Date("2026-10-29"), to: now }], false);
});

it("reads settled days from summaries without issuing any raw telemetry aggregation", async () => {
  await refreshTelemetryDaySummaries(now);
  const aggregates: string[] = [];
  const listener = (e: { commandName: string; command: { aggregate?: string } }) => {
    if (e.commandName === "aggregate") aggregates.push(e.command.aggregate!);
  };
  mongoose.connection.getClient().on("commandStarted", listener);
  try {
    const result = await telemetryWindowCounts([{ key: "closed", from: new Date("2026-10-30"), to: new Date("2026-11-04") }], false, now);
    expect(result.get("closed")!.get("page_view")).toBeGreaterThan(0);
    expect(aggregates).toEqual([]);
  } finally { mongoose.connection.getClient().off("commandStarted", listener); }
});
