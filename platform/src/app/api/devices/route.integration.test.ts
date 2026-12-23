import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Device from "@/lib/models/Device";
import { GET, PATCH, POST } from "./route";

const owner = String(new mongoose.Types.ObjectId());
const stranger = String(new mongoose.Types.ObjectId());
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async (req: Request) => req.headers.get("x-user") }));

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Device.init();
}, 120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => { await Device.deleteMany({}); });

const deviceId = "laptop-device-id";
const request = (method: string, user: string | null, body?: unknown) => new Request("http://localhost/api/devices", {
  method, headers: user ? { "x-user": user } : {}, body: body ? JSON.stringify(body) : undefined,
});
const report = async (name: string) => (await POST(request("POST", owner, { deviceId, name }))).json();
const rename = (name: string, user: string | null = owner) => PATCH(request("PATCH", user, { deviceId, name }));
const listed = async () => (await (await GET(request("GET", owner))).json()).devices.map((d: { name: string }) => d.name);

it("keeps a name given elsewhere while the computer goes on reporting its own", async () => {
  expect(await report("DESKTOP-1")).toMatchObject({ name: "DESKTOP-1" });
  expect((await rename(" Laptop ")).status).toBe(200);
  expect(await listed()).toEqual(["Laptop"]);
  expect(await report("DESKTOP-1")).toMatchObject({ name: "Laptop" });
  expect(await listed()).toEqual(["Laptop"]);
});

it("lets a later rename on the computer itself win", async () => {
  await report("DESKTOP-1");
  await rename("Laptop");
  expect(await report("Den PC")).toMatchObject({ name: "Den PC" });
  expect(await listed()).toEqual(["Den PC"]);
  await rename("Office");
  expect(await listed()).toEqual(["Office"]);
});

it("does not count a rename as the computer being online", async () => {
  await report("DESKTOP-1");
  const seen = (await Device.findOne({ deviceId }).lean())!.lastSeenAt;
  await rename("Laptop");
  expect((await Device.findOne({ deviceId }).lean())!.lastSeenAt).toEqual(seen);
});

it("refuses other accounts, guests, unknown computers and bad names", async () => {
  await report("DESKTOP-1");
  expect((await rename("Mine", stranger)).status).toBe(404);
  expect((await rename("Mine", null)).status).toBe(401);
  expect((await rename("   ")).status).toBe(400);
  expect((await rename("x".repeat(121))).status).toBe(400);
  expect((await rename("a\nb")).status).toBe(400);
  expect(await listed()).toEqual(["DESKTOP-1"]);
});

it("keeps renaming and the streaming permission independent", async () => {
  await report("DESKTOP-1");
  await rename("Laptop");
  expect((await PATCH(request("PATCH", owner, { deviceId, streamingAllowed: false }))).status).toBe(200);
  expect(await listed()).toEqual(["Laptop"]);
  await rename("Office");
  expect((await Device.findOne({ deviceId }).lean())!.streamingAllowed).toBe(false);
});
