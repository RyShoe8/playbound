import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

vi.mock("@/lib/db", () => ({ default: async () => undefined }));

import { handleUserPresenceEnded,sweepStaleParties } from "./sweep";
import {renewLiveRooms,idleSnapshot} from "./idle";
import Party from "@/lib/models/Party";
import Presence from "@/lib/models/Presence";
import PlatformSession from "@/lib/models/PlatformSession";
import { endBrowserTab } from "@/lib/presence/server";
import {PARTY_IDLE_TIMEOUT_MS} from "../types";

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "presence-ended-test" });
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

it("checks ObjectId party membership without a cast error", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  await handleUserPresenceEnded(String(new Types.ObjectId()));
  expect(warning).not.toHaveBeenCalledWith("[party] handleUserPresenceEnded error:", expect.anything());
  warning.mockRestore();
});

it("keeps a quiet live match during reads and sweeps without reviving an abandoned room",async()=>{
  const now=new Date(),expired=new Date(+now-PARTY_IDLE_TIMEOUT_MS-10000);
  const leaderId=new Types.ObjectId();
  const room=()=>({_id:new Types.ObjectId(),leaderId,status:"playing",lastActivity:expired,
    gameSlug:"fixture",members:[{userId:leaderId,role:"leader",ready:true}]});
  const active=room(),abandoned=room(),concurrent=room();
  await Party.collection.insertMany([active,abandoned,concurrent]);
  await Presence.collection.insertOne({userId:leaderId,currentPartyId:String(active._id),status:"playing",lastHeartbeat:now});
  await Party.updateOne({_id:concurrent._id},{$set:{lastActivity:now}});
  expect(await renewLiveRooms([active,abandoned],now)).toEqual(new Set([String(active._id)]));
  expect(await Party.exists(idleSnapshot(concurrent))).toBeNull();
  expect((await Party.findById(active._id)).lastActivity).toEqual(now);
  expect((await Party.findById(abandoned._id)).status).toBe("playing");
  await Party.updateOne({_id:active._id},{$set:{lastActivity:expired}});
  await sweepStaleParties(now);
  expect((await Party.findById(active._id)).status).toBe("playing");
  expect((await Party.findById(concurrent._id)).status).toBe("playing");
  expect((await Party.findById(abandoned._id)).status).toBe("ended");
});

it("closing a tab leaves other tabs, the launcher and the current party alone", async () => {
  const owner = new Types.ObjectId();
  const partyId = new Types.ObjectId();
  await Party.collection.insertOne({
    _id: partyId, leaderId: owner, status: "playing", lastActivity: new Date(),
    members: [{ userId: owner, role: "leader" }],
  });
  await Presence.collection.insertOne({
    userId: owner, platform: "launcher", status: "playing",
    currentPartyId: String(partyId), lastHeartbeat: new Date(),
  });
  await PlatformSession.create(["one", "two", "launcher"].map(sessionId => ({
    userId: owner, sessionId, platform: sessionId === "launcher" ? "launcher" : "web",
  })));
  await endBrowserTab(String(new Types.ObjectId()), "two");
  await endBrowserTab(String(owner), "launcher");
  await endBrowserTab(String(owner), "one");
  await endBrowserTab(String(owner), "one");
  expect(await PlatformSession.distinct("sessionId", { userId: owner, status: "ended" })).toEqual(["one"]);
  expect((await Presence.findOne({ userId: owner })).currentPartyId.toString()).toBe(String(partyId));
  expect((await Party.findById(partyId)).status).toBe("playing");
});
