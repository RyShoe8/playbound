import { findPeople, loadPerson } from "./analyticsPeople";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { daysAgo, periodDocumentCounts } from "./analyticsPeriods";
import User from "@/lib/models/User";
import { computeEngagement, computeDiagnostics, loadActiveMembers, computeActivity, loadCampaignStarts } from "./analyticsSummary";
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
  expect(Object.fromEntries(report.overview.map(m => [m.key, m.totals[1]]))).toMatchObject({
    active: 5, accounts: 0, players: 3, hours: 1, total: 2, plays: 5, session: 60, sessions: 1,
  });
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

it("separates completed installs, outbound attempts, and library sync, and pools rates", async () => {
  const receipt = (event: string, properties = {}, d = 5) => ({ event, properties, createdAt: new Date(Date.UTC(2026, 6, d, 12)) });
  await TelemetryEvent.collection.insertMany([
    receipt("edition_installed"), receipt("game_installed", {installMethod:"launcher"}),
    receipt("game_installed",{installMethod:"mobile_store"}), receipt("game_installed",{installMethod:"manual_claim"}),
    receipt("game_download_clicked"), receipt("official_download_clicked",{surface:"download_choice"}),
    receipt("official_download_clicked",{surface:"mobile_cta"}), { ...receipt("edition_installed"), isBot:true },
    { ...receipt("launcher_install"), anonymousId:"test" }, { ...receipt("launcher_install",{},6), anonymousId:"test" },
    receipt("party_created"), receipt("party_joined"), receipt("party_created",{},1),
    { ...receipt("edition_launched"), userId:"example" }, receipt("edition_launched",{},6), receipt("edition_launched",{},6),
    receipt("launch_failed",{source:"launcher"}), receipt("launch_failed",{source:"website"}),
  ]);
  const activity = await computeActivity(7, "UTC", "2026-07-11");
  const counts = Object.fromEntries(activity.map(m => [m.key, m.totals]));
  expect(counts).toMatchObject({ launcher:[0,1], installs:[0,1], manual:[0,4], clicks:[0,3], claims:[0,1],
    outbound:[0,1], parties:[1,1], failureRate:[null,25] });
  expect(counts.signed[1]).toBeCloseTo(100/3);
});

it("includes browser play exactly once, weights session durations, and compares game ranks", async () => {
  const row = (event:string, day:number, durationMs?:number, platform="browser") => ({
    event, createdAt:new Date(Date.UTC(2026,8,day)), properties:{ gameSlug:"example-game", durationMs, platform },
  });
  await TelemetryEvent.collection.insertMany([
    row("game_started",3), row("game_finished",3,3600000), { ...row("game_started",10), userId:"browser" },
    row("game_finished",10,3600000), { ...row("game_started",10,0,"launcher"), userId:"duplicate" }, row("game_finished",10,3600000,"launcher"),
    row("edition_launched",11), row("game_ended",11,1800000), row("game_ended",11,1800000),
    row("game_ended",12,-1), row("game_ended",15,3600000),
  ]);
  const data = await computeEngagement(7, "UTC","2026-09-15");
  expect(Object.fromEntries(data.overview.map(m => [m.key,m.totals]))).toMatchObject({
    active:[0,1], session:[60,40], hours:[1,2], plays:[1,2], sessions:[1,3],
  });
  expect(data.games[0]).toMatchObject({ previousHours:1, previousLaunches:1, hours:2, launches:2 });
});

it("counts campaign runs at local midnight and excludes previews and the partial day", async () => {
  const run = (startsAt:string, source="live") => ({ runner:{party:"abc"}, campaign:{source,chapters:[{startsAt}]} });
  await mongoose.connection.db!.collection("event_campaigns").insertMany([
    run("2026-03-07T04:59:59.000Z"), run("2026-03-07T05:00:00.000Z"), run("2026-03-08T05:00:00.000Z","local-demo"),
    run("2026-03-14T03:59:59.999Z"), run("2026-03-14T04:00:00.000Z"),
  ]);
  expect((await loadCampaignStarts(7, "America/New_York","2026-03-14")).totals).toEqual([1,2]);
});

it("limits journeys to one signed-in person and pages equal timestamps without leaking private fields", async () => {
  const id = new mongoose.Types.ObjectId(), userId = String(id);
  await User.collection.insertOne({ _id:id, email:"hidden@example.test", username:"Delta", usernameNormalized:"delta" });
  expect(await findPeople("DEL")).toEqual([{id:userId,name:"Delta"}]);
  expect(await findPeople(".*")).toEqual([]);
  const event = { userId, event:"page_view", createdAt:new Date("2026-05-18T00:00Z"), properties:{path:"/games/openra?secret=hidden", message:"hidden"} };
  await TelemetryEvent.collection.insertMany([
    ...Array.from({length:51},() => ({...event})), {...event,userId:"another"}, {...event,isBot:true},
    {...event,createdAt:new Date("2026-05-11T00:00Z")}, {...event,createdAt:new Date("2026-05-25T00:00Z")},
    {...event,event:"game_started",properties:{platform:"launcher"}}, {...event,event:"party_chat_failed"},
  ]);
  const end = new Date("2026-05-25T00:00Z");
  const person = await loadPerson(userId,7,"UTC",end,"current");
  expect(person?.counts[0]).toEqual({label:"Pages",current:51,previous:1});
  expect(person?.rows).toHaveLength(50);
  expect(person?.rows[0].detail).toBe("/games/openra");
  expect(JSON.stringify(person)).not.toContain("hidden");
  expect((await loadPerson(userId,7,"UTC",end,"current","Pages",person!.next!))?.rows).toHaveLength(1);
  expect((await loadPerson(userId,7,"UTC",end,"previous"))?.rows).toHaveLength(1);
  expect((await loadPerson(userId,7,"UTC",end,"today"))?.rows).toHaveLength(1);
  expect(await loadPerson("not-an-id",7,"UTC",end,"previous")).toBeNull();
});
