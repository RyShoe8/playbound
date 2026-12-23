import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { GET as search } from "@/app/api/friends/search/route";
import { POST as request } from "@/app/api/friends/request/route";
import { listFriendRequests } from "./requests";
import User from "@/lib/models/User";
import Friend from "@/lib/models/Friend";
import LibraryEntry from "@/lib/models/LibraryEntry";
import TelemetryEvent from "@/lib/models/TelemetryEvent";

vi.mock("@/lib/db", () => ({ default: async () => mongoose }));
vi.mock("@/lib/catalog", () => ({ listGamesForJoin: async () => [{slug:"one", title:"One"}] }));
vi.mock("@/lib/notifications", () => ({ createFriendRequestNotification: vi.fn(), createFriendAcceptedNotification: vi.fn() }));
vi.mock("@/lib/telemetry/server/trackServerEvent", () => ({ trackServerEvent: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => String(sender) }));

const sender = new mongoose.Types.ObjectId();
const recipient = new mongoose.Types.ObjectId();
const blocked = new mongoose.Types.ObjectId();
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.collection.insertMany([
    ...Array.from({length:25}, (_,i)=>({_id:new mongoose.Types.ObjectId(), username:"OtherNova"+i})),
    {_id:sender, username:"NovaPlayer"},
    {_id:recipient, username:"Nova"},
    {_id:blocked, username:"NovaBlocked"},
    {_id:new mongoose.Types.ObjectId(), username:"NovaDisabled", disabled:true},
    {_id:new mongoose.Types.ObjectId(), username:"NovaRay"},
  ].map(u=>({...u,email:u.username+"@example.test"})));
  await Friend.create({ requesterId:blocked, recipientId:sender, status:"blocked" });
},120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

it("treats input literally, excludes blocked and disabled accounts, ranks before limiting",async()=>{
  const lookup = async (q:string) => (await (await search(new Request("https://test.invalid/?q="+encodeURIComponent(q)))).json()).users;
  expect(await lookup(".*.")).toEqual([]);
  expect(await lookup("no")).toEqual([]);
  const rows = await lookup(" @NOva ");
  expect(rows.slice(0,2).map((r:{username:string})=>r.username)).toEqual(["Nova","NovaRay"]);
  expect(JSON.stringify(rows)).not.toMatch(/NovaBlocked|NovaPlayer|NovaDisabled|email/);
});

it("returns an optional snapshot only to the recipient and clears it on a fresh request",async()=>{
  const submit = async (shareStats:boolean) => (await request(new Request("https://test.invalid/",{
    method:"POST",body:JSON.stringify({ targetUserId:recipient,shareStats }),
  }))).json();
  await LibraryEntry.collection.insertMany([sender,recipient].map(userId=>({userId,gameSlug:"one",installed:true})));
  await TelemetryEvent.collection.insertMany(Array.from({length:10},(_,i)=>({
    userId:i?String(i):String(sender),event:"game_ended",createdAt:new Date(),
    properties:{ gameSlug:"one", platform:"linux", durationMs:i?3600000:7200000 },
  })));
  const response = await submit(true);
  expect(response.success).toBe(true);
  expect(response.request.requestCard).toBeUndefined();
  const incoming = async () => (await listFriendRequests(String(recipient))).incoming[0].card;
  expect(await incoming()).toMatchObject({minutes:120,rank:{game:"One",percentile:10},sharedGames:["One"]});
  expect((await listFriendRequests(String(sender))).outgoing[0].card).toBeUndefined();
  await User.updateOne({_id:sender},{$set:{"preferences.appearOffline":true}});
  expect(await incoming()).toBeUndefined();
  await User.updateOne({_id:sender},{$set:{"preferences.appearOffline":false}});
  await Friend.updateOne({requesterId:sender},{$set:{status:"cancelled"}});
  expect((await submit(false)).success).toBe(true);
  expect(await incoming()).toBeUndefined();
});
