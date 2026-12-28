import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { readActivity } from "./read";
import { readGamingProfile } from "./readProfile";
import { sharedLaunches } from "./partyLaunches";
import { saveEvent } from "../telemetry/server/saveEvent";
vi.mock("@/lib/db", () => ({ default: async () => mongoose }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => [{ slug: "one", title: "One", status: "published" }] }));
vi.mock("@/lib/editions", () => ({
  listEditionsForGames: async () => new Map([["one", [{
    gameSlug: "one", slug: "remix", name: "Remix", status: "active", visibility: "public", virtual: false,
  }]]]),
}));
import { display } from "./display";
import { HOUR } from "./stats";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

it("recovers real server joins without a browser user agent only after both clients start", async () => {
  const gameSlug="openra";
  for (const userId of ["ace","sky"]) {
    await saveEvent({event:"party_join_game",userId,properties:{gameSlug,origin:"server",partyId:"duo"}});
    expect(await sharedLaunches(userId)).toEqual([]);
    await saveEvent({event:"edition_launched",userId,userAgent:"playbound-launcher/0.3.200 (windows; x64)",
      properties:{gameSlug,platform:"windows",source:"launcher"}});
  }
  expect(await sharedLaunches("ace")).toEqual([{slug:gameSlug,party:"duo"}]);
});

it("requires actual game launches by two different accounts, including older web handoffs", async () => {
  const start = Date.now() - HOUR;
  function event(userId:string, name:string, partyId:string | undefined, sec:number, fields={}) {
    return { userId, event:name, createdAt:new Date(start+sec*1000),
      properties:{gameSlug:"test",partyId,platform:"windows",...fields} };
  }
  const join = (user:string, party:string, sec:number) => event(user,"party_join_game",party,sec,{origin:"server"});
  const launch = (user:string, party:string | undefined, sec:number, extras={}) =>
    event(user,"edition_launched",party,sec,extras);
  await TelemetryEvent.collection.insertMany([
    join("host","older",0), join("member","older",1),
    launch("host",undefined,5),launch("member",undefined,7),
    launch("host","mixed",200),join("member","mixed",201),launch("member",undefined,210),
    launch("host","mixed",211),launch("member","mixed",212,{gameSlug:"other"}),
    launch("host","exit",300),event("member","game_ended","exit",350,{durationMs:50000}),
    launch("host","solo",400),launch("host","solo",401),join("member","solo",402),
    event("member","launch_failed",undefined,403),launch("member",undefined,404),
    launch("host","late",600),join("member","late",601),launch("member",undefined,900),
    launch("host","browser",950),launch("member","browser",952,{platform:"browser"}),
    launch("host","wrong",960),launch("member","wrong",961,{gameSlug:"other"}),
    join("host","clicked",1000),join("member","clicked",1001),
    launch("host","ambiguous",1200),join("member","ambiguous",1201),join("member","another",1202),
    launch("member",undefined,1203),
    launch("host","incomplete",1400),event("member","game_ended","incomplete",1410,{durationMs:10000,incomplete:true}),
    event("host","party_created","lobby",1600),event("member","party_joined","lobby",1601),
    launch("host","lobby",1602),
    launch("host","click",1650),event("member","launch_attempted","click",1651),
    event("member","game_started","click",1652),
    launch("host","unlinked",1700),launch("","unlinked",1701),
    launch("host","bot",1800),{...launch("member","bot",1801),isBot:true},
  ]);
  for (const account of ["host","member"]) {
    const shared=await sharedLaunches(account);
    expect(shared.map(p=>p.party).sort()).toEqual(["exit","mixed","older"]);
    const profile=await readGamingProfile(account,0,[{slug:"test",title:"Test"}]);
    expect(profile.parties).toBe(3);
    expect((await readActivity("test",account,"UTC",0)).me?.parties).toBe(3);
  }
});
it("scopes progress to the account and game and ignores renderer, handoff, incomplete and failed events", async () => {
  const at = Date.now() - HOUR;
  function row(event: string, userId: string, extras = {}, ms = 0) {
    return {
      event,
      userId,
      createdAt: new Date(at + ms),
      properties: { gameSlug: "one", platform: "linux", editionSlug: "remix", ...extras },
    };
  }
  await TelemetryEvent.collection.insertMany([
    row("edition_launched", "a", { partyId: "x", gameplaySessionId: "q" }),
    row("edition_launched", "a", { partyId: "solo" }),
    row("edition_launched", "b", { partyId: "x" }),
    row("edition_launched", "b", { partyId: "x" }),
    row("game_ended", "a", { durationMs: HOUR, gameplaySessionId: "q" }, HOUR),
    row("game_ended", "b", { durationMs: HOUR / 2 }, HOUR),
    row("game_ended", "a", { durationMs: HOUR, incomplete: true }, HOUR),
    row("game_finished", "a", { platform: "launcher", durationMs: HOUR }, HOUR),
    row("game_finished", "a", { platform: "browser", durationMs: HOUR }, HOUR),
    row("save_operation", "a", { operation: "snapshot", outcome: "no-saves" }),
    row("save_operation", "b", { operation: "snapshot", outcome: "captured" }),
    row("save_operation", "a", { operation: "upload", outcome: "uploaded", gameSlug: "other" }),
  ]);
  const a = await readActivity("one", "a", "UTC", 0);
  expect(a).toMatchObject({
    peak: 2,
    average: HOUR * 0.75,
    me: { total: HOUR, sessions: 2, parties: 1, saved: false, triedEdition: true },
  });
  expect(
    display(a, "UTC")
      .badges.filter((b) => b.unlocked)
      .map((b) => b.name),
  ).toContain("Partier");
  const profile = await readGamingProfile("a");
  expect(profile).toMatchObject({ games: 1, total: HOUR, sessions: 2, parties: 1 });
  expect(profile).not.toHaveProperty("lastSession");
  const owner = await readGamingProfile("a", 0, undefined, true);
  expect(owner).toHaveProperty("lastSession", {
    slug: "one", minutes: 60, shared: false, edition: null,
    review: { editionSlug: "remix", name: "Remix" },
  });
  expect(profile.medals.map(m => m.name).sort()).toEqual(
    display(a, "UTC").badges.filter(b => b.unlocked).map(b => b.name).sort(),
  );
  expect((await readActivity("one", "b", "UTC", 0)).me?.saved).toBe(true);
  expect(display(await readActivity("one", null, "UTC", 0), "UTC")).toMatchObject({
    personal: null,
    earned: 0,
  });
});
