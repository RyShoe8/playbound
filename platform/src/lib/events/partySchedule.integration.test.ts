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

it("prioritizes only live or imminent commitments, including unlisted events beyond the first public page",async()=>{
  const { nextCommitment } = await import("./partyPreparation");
  const now = new Date();
  const soon = (minutes:number)=>new Date(+now+minutes*60000);
  const tentative=party("Tentative",{startsAt:soon(1)});
  const accepted=party("Team night",{startsAt:soon(45),visibility:"unlisted",gameSlug:"demo",editionSlug:"blue"});
  const hosting=party("Mine",{startsAt:soon(70),organizerId:player});
  await PlatformEvent.collection.insertMany([
    ...Array.from({length:26},()=>party("Public",{startsAt:soon(1)})),
    party("Too late",{startsAt:soon(380),organizerId:player}),
    party("Cancelled",{startsAt:soon(1),organizerId:player,status:"cancelled"}),
    party("Transferred",{startsAt:soon(1),createdBy:player,organizerId:other}),
    party("Ended",{startsAt:soon(-180),organizerId:player}),
    tentative,accepted,hosting,
  ]);
  await EventRsvp.collection.insertMany([
    {userId:player,eventId:tentative._id,status:"maybe"},
    {userId:player,eventId:accepted._id,status:"going"},
  ]);
  expect(await nextCommitment(String(player),now)).toMatchObject({id:String(accepted._id),title:"Team night",editionSlug:"blue"});
  expect(await nextCommitment(String(new Types.ObjectId()),now)).toBeNull();
  await EventRsvp.deleteMany({userId:player});
  expect((await nextCommitment(String(player),now))?.id).toBe(String(hosting._id));
  vi.stubEnv("PLAYBOUND_PARTY_PLANS","0");
  try { expect(await nextCommitment(String(player),now)).toBeNull(); }
  finally { vi.unstubAllEnvs(); }
});

it("opens a launcher invitation before RSVP only for its recipient and excludes blocked senders", async () => {
  const { GET: eventDetail } = await import("@/app/api/events/[id]/route");
  const { default: Notification } = await import("@/lib/models/Notification");
  const { default: Friend } = await import("@/lib/models/Friend");
  const plan = party("Invitation", { visibility: "unlisted" });
  const id = String(plan._id);
  await PlatformEvent.collection.insertOne(plan);
  const loadInvite = () => eventDetail(new Request("http://localhost/api/events/" + id, {
    headers: { authorization: "Bearer fixture" },
  }), { params: Promise.resolve({ id }) });
  const notice = { type: "friend_message", title: "Party", href: "/events/" + id,
    dedupeKey: "planned-party:" + id, meta: { senderId: String(other) } };
  await Notification.create({ ...notice, userId: new Types.ObjectId() });
  expect((await loadInvite()).status).toBe(404);
  await Notification.create({ ...notice, userId: player });
  const response = await loadInvite();
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data).toMatchObject({ event: { id }, myRsvp: null, preparation: null });
  expect(data.lobby).toBeUndefined();
  await Friend.collection.insertOne({ requesterId: player, recipientId: other, status: "blocked" });
  expect((await loadInvite()).status).toBe(404);
}, 30000);
