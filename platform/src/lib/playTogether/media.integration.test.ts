import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { beforeAll, afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { Passes } from "@/lib/multiPass/store";
import { POST as join } from "@/app/api/parties/[id]/media/route";
import { POST as verify } from "@/app/api/integrations/nucleas/media/route";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { mediaEnabled } from "./media";

vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: vi.fn() }));
vi.mock("@/lib/realtime/partyVersion", () => ({ bumpPartyVersion: vi.fn() }));

let mongo: MongoMemoryServer, room: string, subject: string;
const key = "a".repeat(43),
  callback = "b".repeat(43),
  ticket = "c".repeat(43);
const outgoing = vi.fn();
const request = () =>
  join(
    new Request("https://example.test", {
      method: "POST",
      body: JSON.stringify({ tier: "premium", name: "Someone else" }),
    }),
    { params: Promise.resolve({ id: room }) },
  );
const check = (members: unknown, token = callback) =>
  verify(
    new Request("https://example.test", {
      method: "POST",
      headers: { authorization: "Bearer " + token },
      body: JSON.stringify({ members }),
    }),
  );

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  subject = String(
    (await User.collection.insertOne({ username: "Rae", email: "rae@example.test" })).insertedId,
  );
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  vi.stubEnv("NUCLEAS_MEDIA_KEY", key);
  vi.stubEnv("NUCLEAS_MEDIA_CALLBACK_KEY", callback);
  vi.mocked(getFriendsUserId).mockResolvedValue(subject);
  vi.stubGlobal(
    "fetch",
    outgoing.mockReset().mockImplementation(async () => Response.json({ ticket })),
  );
  await Party.deleteMany({});
  await Passes.deleteMany({});
  room = String(
    (
      await Party.create({
        leaderId: subject,
        members: [{ userId: subject, role: "leader" }],
        status: "forming",
      })
    )._id,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("keeps voice optional and rejects unsigned, non-member, disabled and ended calls", async () => {
  vi.stubEnv("NUCLEAS_MEDIA_KEY", undefined);
  expect(mediaEnabled()).toBe(false);
  expect((await request()).status).toBe(503);
  vi.stubEnv("NUCLEAS_MEDIA_KEY", key);
  vi.mocked(getFriendsUserId)
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(String(new mongoose.Types.ObjectId()));
  expect((await request()).status).toBe(401);
  expect((await request()).status).toBe(403);
  await Party.updateOne({ _id: room }, { voiceEnabled: false });
  expect((await request()).status).toBe(403);
  await Party.updateOne({ _id: room }, { voiceEnabled: true, status: "ended" });
  expect((await request()).status).toBe(403);
  expect(outgoing).not.toHaveBeenCalled();
});

it("derives identity and MultiPass from stored records and returns only a one-use ticket", async () => {
  const response = await request();
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ ticket });
  expect(outgoing.mock.calls[0][0]).toBe("https://browser.nucleas.app/media/v1/sessions");
  expect(JSON.parse(outgoing.mock.calls[0][1].body)).toEqual({ room, subject, name: "Rae", tier: "free" });
  await Passes.create({ _id: subject, grantSeats: 4, grantUntil: new Date(Date.now() + 60000) });
  await request();
  expect(JSON.parse(outgoing.mock.calls[1][1].body).tier).toBe("premium");
  outgoing.mockResolvedValueOnce(Response.json({ ticket: "https://untrusted.example" }));
  expect((await request()).status).toBe(503);
});

it("checks the callback key separately and rechecks membership and access in order", async () => {
  const rows = [
    { room, subject, tier: "free" },
    { room, subject, tier: "premium" },
  ];
  expect((await check(rows, key)).status).toBe(401);
  expect((await check([{ ...rows[0], room: { $ne: null } }])).status).toBe(400);
  await Passes.create({ _id: subject, status: "active", seats: 4, periodEnd: new Date(1) });
  expect(await (await check(rows)).json()).toEqual({ allowed: [true, false] });
  await Passes.updateOne({ _id: subject }, { periodEnd: new Date(Date.now() + 60000) });
  expect(await (await check(rows)).json()).toEqual({ allowed: [false, true] });
  await Party.updateOne({ _id: room }, { members: [] });
  expect(await (await check(rows)).json()).toEqual({ allowed: [false, false] });
});
