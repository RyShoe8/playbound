import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { POST as route } from "@/app/api/v1/[...segments]/route";
import { hashLauncherToken } from "@/lib/library";
import LauncherCredential from "@/lib/models/LauncherCredential";
import Friend from "@/lib/models/Friend";
import User from "@/lib/models/User";
import Party from "@/lib/models/Party";
import { connectGame } from "./client";

vi.mock("@/lib/db",()=>({default:async()=>mongoose}));
const build={game:"fixture-private",edition:"official",version:"1",protocol:"1",platform:"win32",contentDigest:"test"};
const ids=Array.from({length:4},()=>String(new mongoose.Types.ObjectId()));
const local:typeof fetch=async(input,init)=>{
  const segments=new URL(String(input)).pathname.split("/").slice(3);
  return route(new Request(input,init),{params:Promise.resolve({segments})});
};
let mongo:MongoMemoryReplSet;
let clients:Awaited<ReturnType<typeof connectGame>>[];
beforeAll(async()=>{
  mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:"native-matching"});
  vi.stubEnv("PLAYBOUND_NATIVE_READ","1");
  vi.stubEnv("PLAYBOUND_NATIVE_WRITE","1");
  vi.stubEnv("PLAYBOUND_NATIVE_PILOTS",JSON.stringify([{build,maxPlayers:4,users:ids}]));
  clients=await Promise.all(ids.map(async(id,i)=>{
    const token="launcher-"+i;
    await User.collection.insertOne({_id:new mongoose.Types.ObjectId(id),username:"pilot"+i,email:i+"@example.test"});
    await LauncherCredential.create({userId:id,tokenHash:hashLauncherToken(token)});
    const result=await local("https://test/api/v1/auth/launch-grant",{method:"POST",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({build})});
    return connectGame("https://test",build,(await result.json()).launchGrant,local);
  }));
  await Promise.all([mongoose.models.NativeRoom.init(),mongoose.models.NativeTicket.init()]);
},120000);
beforeEach(async()=>{
  vi.stubEnv("PLAYBOUND_NATIVE_MATCH","1");
  await Promise.all([Friend.deleteMany({}),Party.deleteMany({}),mongoose.models.NativeRoom.deleteMany({}),
    mongoose.models.NativeTicket.deleteMany({}),LauncherCredential.updateMany({},{$set:{revokedAt:null}})]);
});
afterAll(async()=>{vi.unstubAllEnvs();await mongoose.disconnect();await mongo?.stop();});

it("isolates private invitations, validates friendship and applies blocks to discovery and inboxes",async()=>{
  const [host,guest,outsider]=clients;
  const privateRoom=await host.create("Friends",3,"invite-room","invite");
  const room=host.room(privateRoom.id);
  expect((await guest.browse()).items).toEqual([]);
  await expect(guest.room(privateRoom.id).snapshot()).rejects.toThrow("NOT_FOUND");
  await expect(room.invite(ids[1],"invite-key")).rejects.toThrow("PRIVACY");
  const friend=await Friend.create({requesterId:ids[0],recipientId:ids[1],status:"accepted"});
  await room.invite(ids[1],"invite-key");
  await room.invite(ids[1],"invite-key");
  const {items}=await guest.offers();
  expect(items).toHaveLength(1);
  expect(items[0].roomId).toBeUndefined();
  await expect(outsider.respond(items[0].offerId,"accept",1)).rejects.toThrow("NOT_FOUND");
  const accepted=await guest.respond(items[0].offerId,"accept",1);
  expect(accepted.roomId).toBe(privateRoom.id);
  expect((await room.snapshot()).held).toBe(0);
  const join=guest.room(privateRoom.id);
  const handoff=await join.join((await join.preview()).roomRevision,"guest-key");
  await join.arrive(handoff.attemptId,1,"arrival-key");
  const listed=await host.create("Open",4,"public-room");
  expect((await guest.browse()).items[0].id).toBe(listed.id);
  await Friend.updateOne({_id:friend._id},{$set:{status:"blocked"}});
  expect((await guest.browse()).items).toEqual([]);
  await expect(join.inbox()).rejects.toThrow("NOT_FOUND");
  await expect(room.roster()).rejects.toThrow("NOT_FOUND");
  await join.leave();
  expect((await room.roster()).members).toHaveLength(1);
});

it("requires both accepts, binds one private room and lets each client confirm only its own arrival",async()=>{
  const [a,b,c]=clients;
  const first=await a.quickMatch("duel","na","search-one");
  const second=await b.quickMatch("duel","na","search-two");
  expect(first.state).toBe("searching");
  expect(second.state).toBe("offered");
  const ticket=a.ticket(first.ticketId);
  expect((await ticket.poll()).offerId).toBe(second.offerId);
  expect((await a.offers()).items[0].source).toBe("queue");
  await expect(c.ticket(first.ticketId).poll()).rejects.toThrow("NOT_FOUND");
  await expect(c.respond(second.offerId!,"accept",2)).rejects.toThrow("NOT_FOUND");
  expect(await mongoose.models.NativeRoom.countDocuments()).toBe(0);
  await Promise.all([a.respond(second.offerId!,"accept",2),b.respond(second.offerId!,"accept",2)]);
  const matched=await ticket.poll();
  expect(matched.state).toBe("matched");
  expect((await b.respond(second.offerId!,"accept",2)).roomId).toBe(matched.roomId);
  expect(await mongoose.models.NativeRoom.countDocuments()).toBe(1);
  expect(await Party.countDocuments()).toBe(0);
  expect((await c.browse()).items).toEqual([]);
  await expect(c.room(matched.roomId!).snapshot()).rejects.toThrow("NOT_FOUND");
  const rooms=[a.room(matched.roomId!),b.room(matched.roomId!)];
  const seats=await Promise.all(rooms.map(r=>r.recover()));
  expect(seats.map(s=>s.role).sort()).toEqual(["host","member"]);
  await expect(rooms[0].arrive(seats[1].attemptId,1,"wrong-client")).rejects.toThrow("EXPIRED");
  await Promise.all(rooms.map((r,n)=>r.arrive(seats[n].attemptId,1,"own-client")));
  expect((await rooms[0].roster()).members).toHaveLength(2);
  await rooms[1].leave();
  await expect(rooms[0].snapshot()).rejects.toThrow("NOT_FOUND");
});

it("keeps incompatible and blocked searches separate and cannot renew a dead ticket",async()=>{
  const [a,b,c]=clients;
  await Friend.create({requesterId:ids[0],recipientId:ids[1],status:"blocked"});
  const one=await a.quickMatch("duel","na","search-one");
  expect((await b.quickMatch("duel","na","search-two")).state).toBe("searching");
  expect((await c.quickMatch("duel","eu","search-three")).state).toBe("searching");
  await mongoose.models.NativeTicket.updateOne({_id:one.ticketId},{$set:{expiresAt:new Date(Date.now()-1000)}});
  await expect(a.ticket(one.ticketId).heartbeat()).rejects.toThrow("EXPIRED");
  expect((await a.quickMatch("duel","na","search-one")).state).toBe("expired");
  expect((await a.quickMatch("duel","na","new-search")).state).toBe("searching");
  vi.stubEnv("PLAYBOUND_NATIVE_MATCH","0");
  expect((await b.capabilities()).supported).not.toContain("quickMatch");
  await b.ticket((await mongoose.models.NativeTicket.findOne({player:ids[1]}))!._id).cancel();
});

it("pairs at most one challenger, and decline leaves no memberships",async()=>{
  const [a,b,c]=clients;
  const waiting=await a.quickMatch("duel","na","search-one");
  const pair=await Promise.all([b.quickMatch("duel","na","search-two"),c.quickMatch("duel","na","search-three")]);
  expect(pair.map(t=>t.state).sort()).toEqual(["offered","searching"]);
  const id=(await a.ticket(waiting.ticketId).poll()).offerId!;
  await a.respond(id,"decline",2);
  expect((await a.ticket(waiting.ticketId).poll()).state).toBe("cancelled");
  expect(await mongoose.models.NativeRoom.countDocuments()).toBe(0);
});

it("rechecks the earlier acceptor's credential when the second player accepts",async()=>{
  const [a,b]=clients;
  await a.quickMatch("duel","na","first-search");
  const match=await b.quickMatch("duel","na","second-search");
  expect((await a.respond(match.offerId!,"accept",2)).state).toBe("accepted");
  await LauncherCredential.updateOne({userId:ids[0]},{$set:{revokedAt:new Date()}});
  await expect(b.respond(match.offerId!,"accept",2)).rejects.toThrow("AUTH_REQUIRED");
  expect(await mongoose.models.NativeRoom.countDocuments()).toBe(0);
});
