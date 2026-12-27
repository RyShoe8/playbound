import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { daysAgo, periodDocumentCounts } from "./analyticsPeriods";
import User from "@/lib/models/User";
import { computeEngagement, computeDiagnostics, loadActiveMembers } from "./analyticsSummary";
import { refreshTelemetryDaySummaries } from "@/lib/telemetry/dailyCounts";

vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "analytics-summary-test" });
  await TelemetryEvent.collection.insertMany([
    // Repeated events count separately; repeated identities count only once.
    { event: "page_view", sessionId: "s1", userId: "u1", createdAt: new Date(), isBot: false },
    { event: "page_view", sessionId: "s1", userId: "u1", createdAt: new Date(), isBot: false },
    // Older records without isBot must remain visible. Anonymous users are excluded.
    { event: "login", sessionId: "s2", userId: null, createdAt: new Date() },
    { event: "page_view", sessionId: "s1", userId: "u1", createdAt: daysAgo(8), isBot: false },
    { event: "page_view", sessionId: "s3", userId: "u3", createdAt: daysAgo(40), isBot: false },
    { event: "page_view", sessionId: "bot", userId: "bot", createdAt: new Date(), isBot: true },
    { event: "page_view", sessionId: "bot", userId: "bot", createdAt: daysAgo(8), isBot: true },
    { event: "page_view", sessionId: "bot", userId: "bot", createdAt: daysAgo(40), isBot: true },
  ]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

it("keeps simple period filters and property-filtered reports identical after summary bootstrap", async () => {
  const filters = [
    {}, { event: "page_view" }, { event: { $in: ["page_view", "login"] }, isBot: { $ne: true } },
    { event: { $in: [] } }, { isBot: true }, { event: "page_view", userId: "u1" },
  ];
  // Compare the optimized model path to the unchanged raw-aggregation path.
  const rawModel = {
    aggregate: TelemetryEvent.aggregate.bind(TelemetryEvent),
    countDocuments: TelemetryEvent.countDocuments.bind(TelemetryEvent),
  };

  await refreshTelemetryDaySummaries();

  for (const filter of filters) {
    expect(await periodDocumentCounts(TelemetryEvent, filter, "UTC"))
      .toEqual(await periodDocumentCounts(rawModel, filter, "UTC"));
  }
});

it("deduplicates accounts, keeps inactive visitors out and splits first and returning launcher players", async () => {
  const old = new mongoose.Types.ObjectId(), newcomer = new mongoose.Types.ObjectId();
  const end = "2026-03-14";
  const at = (date: string) => new Date(date + "T20:00:00Z");
  const launch = (id: unknown, date: string) => ({
    userId: String(id), event: "edition_launched", createdAt: at(date), properties: { gameSlug: "openra" },
  });
  await User.collection.insertMany([
    { _id: old, username: "older", email: "old@example.test", createdAt: at("2025-08-12") },
    { _id: newcomer, username: "new", email: "new@example.test", createdAt: at("2026-03-02") },
  ]);
  await TelemetryEvent.collection.insertMany([
    launch(old, "2025-08-12"), launch(old, "2026-03-08"), launch(old, "2026-03-08"),
    launch(newcomer, "2026-03-03"), launch(newcomer, "2026-03-10"),
    launch("week2", "2026-02-28"), launch("week2", "2026-03-08"),
    { ...launch("bot", "2026-03-10"), isBot: true },
    { ...launch("guest", "2026-03-11"), userId: null },
    { ...launch("post", "2026-03-09"), event: "party_created" },
    { ...launch("post", "2026-03-09"), event: "party_joined" },
    { ...launch("passive", "2026-03-10"), event: "page_view" },
    { ...launch("redirect", "2026-03-10"), event: "game_installed" },
    { ...launch(old, "2026-03-09"), event: "game_ended", properties: { durationMs: 3600000, gameSlug: "openra" } },
    { ...launch(old, "2026-03-09"), event: "game_ended", properties: { durationMs: 3600000, incomplete: true } },
    { ...launch("too late", "2026-03-14"), createdAt: new Date("2026-03-14T04:00:00Z") },
    { ...launch("late night", "2026-03-08"), event: "discussion_reply", createdAt: new Date("2026-03-08T04:59:00Z") },
  ]);
  const report = await computeEngagement(7, "America/New_York", end);
  expect(await loadActiveMembers("America/New_York", end)).toEqual({current: 5, previous: 0});
  expect(report.overview.map(m => m.totals[1])).toEqual([5, 0, 3, 1]);
  expect(report.overview[0].daily.slice(-7)).toEqual([1, 2, 1, 1, 0, 0, 0]);
  expect(report.breakdown.find(b => b.label.includes("party"))?.value).toBe(1);
  expect(report.journey.map(m => m.totals[1])).toEqual([0, 5, 100, 100]);
  expect(report.journey[2].daily.filter(x => x != null)).toEqual([100]);
  expect(report.games[0]).toMatchObject({ slug: "openra", launches: 5, hours: 1 });
  expect(JSON.stringify(report)).not.toContain(String(newcomer));
});

it("keeps diagnostics separate and honors bot flags, source, surface and installation identity", async () => {
  const createdAt = new Date("2025-12-29T00:00Z");
  await TelemetryEvent.collection.insertMany([
    { event: "launcher_install", anonymousId: "device", createdAt },
    { event: "launcher_install", anonymousId: "device", createdAt },
    { event: "edition_launched", createdAt, userId: "one" },
    { event: "edition_launched", createdAt, userId: "one" },
    { event: "edition_launched", createdAt, userId: null },
    { event: "discussion_reply", createdAt }, { event: "discussion_reply", createdAt },
    { event: "guide_viewed", createdAt }, { event: "guide_viewed", createdAt, isBot: true },
    { event: "launch_failed", properties: { source: "launcher" }, createdAt },
    { event: "launch_failed", properties: { source: "website" }, createdAt },
    { event: "official_download_clicked", properties: { surface: "mobile_cta" }, createdAt },
    { event: "official_download_clicked", properties: { surface: "unrelated" }, createdAt },
  ]);
  const report = await computeDiagnostics(90, "UTC", "2026-01-01");
  expect(report.metrics.slice(0, 3).map(m => m.totals[1])).toEqual([1, 1, 1]);
  expect(report.metrics[0].daily).toHaveLength(180);
  const values = new Map(report.breakdown.map(r => [r.label, r.value]));
  expect(values.get("New launcher installations")).toBe(1);
  expect(values.get("Signed-in share of launches")).toBeCloseTo(200 / 3);
  expect(values.get("Launch failure rate")).toBe(25);
  expect(values.get("Posts and replies")).toBe(2);
});
