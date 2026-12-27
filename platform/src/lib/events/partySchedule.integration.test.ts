import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { GET } from "@/app/api/events/scheduled/route";
import PlatformEvent from "@/lib/models/PlatformEvent";
import EventRsvp from "@/lib/models/EventRsvp";
import type { PartySchedule } from "./partySchedule";

const player = new Types.ObjectId();
const other = new Types.ObjectId();
let signedIn = false;
let mongo: MongoMemoryServer;
vi.mock("@/lib/db", () => ({default: async () => { if (!mongoose.connection.db) throw Error(); }}));
vi.mock("@/lib/auth", () => ({authOptions:{}}));
vi.mock("next-auth/next", () => ({getServerSession: async () => signedIn ? {user:{id:String(player)}} : null}));
vi.mock("@/lib/library", () => ({
  userFromLauncherBearer: async (r: Request) => r.headers.get("authorization") === "Bearer fixture" ? {_id:player} : null,
}));
vi.mock("@/lib/access/discover", () => ({
  filterDiscoverableBySlug: (rows: PartySchedule["events"], slug: (row: PartySchedule["events"][number]) => string | null) =>
    rows.filter(row => slug(row) !== "muted"),
}));

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri("party_schedule"));
}, 60000);
beforeEach(async () => {
  signedIn = false;
  await Promise.all([PlatformEvent.deleteMany({}), EventRsvp.deleteMany({})]);
});
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

const start = new Date(Date.now() + 86400000);
function party(title: string, options: Record<string, unknown> = {}) {
  return { _id: new Types.ObjectId(), title, eventType:"party", status:"published",
    visibility:"public", createdBy:other, startsAt:start, ...options };
}
async function load(after = "", bearer = false) {
  const response = await GET(new Request("http://localhost/api/events/scheduled?after="+after,
    {headers:bearer ? {authorization:"Bearer fixture"} : {}}));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  return await response.json() as PartySchedule;
}

it("isolates host and RSVP visibility for session and launcher users", async () => {
  const privateEvent = {visibility:"unlisted"};
  const going = party("RSVP",{...privateEvent,gameSlug:"muted"});
  const maybe = party("Maybe",privateEvent);
  const declined = party("Declined",privateEvent);
  await PlatformEvent.collection.insertMany([
    party("Public"),party("Hidden",privateEvent),party("Muted suggestion",{gameSlug:"muted"}),
    party("Mine",{...privateEvent,organizerId:player}),
    party("Legacy",{...privateEvent,createdBy:player}),
    party("Transferred",{...privateEvent,createdBy:player,organizerId:other}),
    going,maybe,declined,
  ]);
  await EventRsvp.collection.insertMany([going,maybe,declined].map((event,i) =>
    ({eventId:event._id,userId:player,status:["going","maybe","not_going"][i]})));
  expect((await load()).events.map(row=>row.title)).toEqual(["Public"]);
  const launcher = await load("",true);
  signedIn = true;
  const web = await load();
  expect(web).toEqual(launcher);
  expect(web.events.filter(e=>e.mine).map(e=>e.title).sort()).toEqual(["Legacy","Maybe","Mine","RSVP"]);
  expect(web.events.filter(e=>!e.mine).map(e=>e.title)).toEqual(["Public"]);
});

it("includes live, imminent and tomorrow, excluding expired, cancelled, draft and non-party events", async () => {
  const now = Date.now();
  await PlatformEvent.collection.insertMany([
    party("Soon",{startsAt:new Date(now+900000)}), party("Tomorrow"),
    party("Live",{startsAt:new Date(now-60000)}),party("Expired",{startsAt:new Date(now-7200001)}),
    party("Ended",{startsAt:new Date(now-60000),endsAt:new Date(now-1000)}),
    ...["cancelled","draft","completed"].map(status=>party(status,{status})),
    party("Cup",{eventType:"tournament"}),party("Mission",{eventType:"campaign"}),
  ]);
  expect((await load()).events.map(e=>[e.title,e.live])).toEqual([["Live",true],["Soon",false],["Tomorrow",false]]);
});

it("pages through equal start times without duplicates and rejects malformed cursors", async () => {
  await PlatformEvent.collection.insertMany(Array.from({length:27},(_,i)=>party(String(i))));
  const first = await load();
  expect(first.events).toHaveLength(25);
  const last = await load(first.next!);
  expect(last.next).toBeNull();
  expect(new Set([...first.events,...last.events].map(e=>e.id)).size).toBe(27);
  expect((await GET(new Request("http://localhost/api/events/scheduled?after=123.bad"))).status).toBe(400);
});
