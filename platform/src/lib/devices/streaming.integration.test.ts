import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { GET as list, PATCH as permission, POST as register } from "@/app/api/devices/route";
import { GET as poll, POST as requestStream } from "@/app/api/remote-play/requests/route";
import Device from "@/lib/models/Device";
import RemotePlaySession from "@/lib/models/RemotePlaySession";

vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/friendsAuth", () => ({
  getFriendsUserId: async (request: Request) => request.headers.get("test-user"),
}));

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
}, 120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

const userId = String(new Types.ObjectId());
const deviceId = "living-room-pc";
const url = "http://localhost/api/devices";
function request(body?: object, method = "POST", owner = userId) {
  return new Request(url, {
    method, headers: {"x-playbound-stream-key":(body && "deviceId" in body && body.deviceId===deviceId?"a":"b").repeat(64),"test-user": owner, "content-type": "application/json"},
    body: JSON.stringify(body),
  });
}
const setAllowed = (streamingAllowed: boolean) => permission(request({deviceId, streamingAllowed}, "PATCH"));
const heartbeat = (remotePlayHost: boolean) => register(request({
  deviceId, name: "Living room", capabilities: {remotePlayHost, remotePlayClient: true, remotePlayV2:true, rubylightHost:true,nightjarClient:true},
}));
const play = () => requestStream(request({protocol:2,provider:"nightjar",targetProof:"a".repeat(64),requestKey:crypto.randomUUID(),hostDeviceId: deviceId, clientDeviceId: "other-computer", gameSlug: "openra"}));
const pending = async () => (await (await poll(new Request(url + "?forDevice=" + deviceId, {
  headers: {"test-user": userId,"x-playbound-stream-key":"a".repeat(64)},
}))).json()).requests;

it("only edits an existing computer owned by the signed-in account", async () => {
  const body = {deviceId: "separate-computer", streamingAllowed: false};
  await register(request({deviceId: body.deviceId, name: "Desk"}));
  expect((await permission(request(body, "PATCH", ""))).status).toBe(401);
  expect((await permission(request(body, "PATCH", String(new Types.ObjectId())))).status).toBe(404);
  expect((await permission(request({...body, streamingAllowed: "false"}, "PATCH"))).status).toBe(400);
  expect((await permission(request({...body, userId}, "PATCH"))).status).toBe(400);
  expect((await permission(request({...body, deviceId:"unknown-computer"}, "PATCH"))).status).toBe(404);
  expect(await Device.countDocuments({deviceId:body.deviceId})).toBe(1);
  expect(await Device.findOne({deviceId:body.deviceId})).toMatchObject({streamingAllowed:true});
});

it("blocks pending and future streams across heartbeats while preserving active sessions and local opt-outs", async () => {
  await heartbeat(true);
  await register(request({deviceId:"other-computer",name:"Client",capabilities:{remotePlayV2:true,rubylightHost:true,nightjarClient:true,remotePlayClient:true}}));
  const active = await (await play()).json();
  await RemotePlaySession.updateOne({_id: active.id}, {$set:{status:"streaming",phase:"streaming",reserved:false}});
  const queued = await (await play()).json();
  expect(await pending()).toHaveLength(1);
  expect((await setAllowed(false)).ok).toBe(true);
  await heartbeat(true);
  const {devices} = await (await list(request(undefined, "GET"))).json();
  expect(devices).toContainEqual(expect.objectContaining({
    deviceId, streamingAllowed:false, launcherHosting:true,
    capabilities:expect.objectContaining({remotePlayHost:false, remotePlayClient:true}),
  }));
  expect(await pending()).toHaveLength(0);
  expect((await play()).status).toBe(409);
  expect(await RemotePlaySession.findById(active.id)).toMatchObject({status:"streaming"});
  expect(await RemotePlaySession.findById(queued.id)).toMatchObject({status:"declined"});
  await heartbeat(false);
  expect((await setAllowed(true)).ok).toBe(true);
  expect((await play()).status).toBe(409);
  await heartbeat(true);
  expect((await play()).status).toBe(201);

  const lastSeenAt = new Date(0);
  await Device.updateOne({userId,deviceId}, {$set:{lastSeenAt}});
  await setAllowed(false);
  await setAllowed(true);
  expect((await play()).status).toBe(409);
  expect(await Device.findOne({userId,deviceId})).toMatchObject({lastSeenAt});
});
