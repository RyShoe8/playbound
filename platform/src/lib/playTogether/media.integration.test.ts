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

import { POST as control } from "@/app/api/parties/[id]/media/[action]/route";

function command(action: string, data = {}, id = room, origin = "https://example.test") {
  return control(
    new Request("https://example.test/api/parties/" + id + "/media/" + action, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify(data),
    }),
    { params: Promise.resolve({ id, action }) },
  );
}

it("binds a call to the signed-in member and party and releases it after removal", async () => {
  const session = "f".repeat(43);
  outgoing
    .mockResolvedValueOnce(Response.json({ ticket }))
    .mockResolvedValueOnce(
      Response.json({
        session,
        token: "public-grant",
        url: "wss://browser.nucleas.app/livekit",
        tier: "free",
      }),
    );
  const response = await command("connect");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const grant = await response.json();
  expect(grant).toMatchObject({ token: "public-grant", tier: "free", camera: false });
  expect(JSON.stringify(grant)).not.toContain(session);
  const input = { session: grant.session, enabled: true };
  const other = String(new mongoose.Types.ObjectId());
  expect((await command("share", input, other)).status).toBe(403);
  vi.mocked(getFriendsUserId).mockResolvedValueOnce(other);
  expect((await command("leave", { session: grant.session })).status).toBe(403);
  expect(outgoing).toHaveBeenCalledTimes(2);
  expect((await command("share", input)).status).toBe(200);
  expect(outgoing.mock.calls[2][1].headers.authorization).toBe("Bearer " + session);
  await Party.updateOne({ _id: room }, { members: [] });
  expect((await command("share", input)).status).toBe(403);
  expect((await command("share", { ...input, enabled: false })).status).toBe(200);
  expect((await command("leave", { session: grant.session })).status).toBe(200);
  expect(outgoing.mock.calls.at(-1)?.[0]).toMatch(/\/leave$/);
});

it("rejects cross-origin requests, client-chosen permissions, stale tickets and duplicate connections", async () => {
  expect((await command("connect", {}, room, "https://other.test")).status).toBe(403);
  expect((await command("connect", { tier: "premium" })).status).toBe(400);
  expect((await command("leave", { session: "invalid" })).status).toBe(400);
  expect(outgoing).not.toHaveBeenCalled();
  for (const status of [401, 409, 429]) {
    outgoing
      .mockResolvedValueOnce(Response.json({ ticket }))
      .mockResolvedValueOnce(Response.json({ error: "upstream" }, { status }));
    const result = await command("connect");
    expect(result.status).toBe(status);
    expect(await result.text()).not.toContain("upstream");
  }
  vi.stubEnv("PLAYBOUND_PARTY_CALLS", "0");
  expect((await command("connect")).status).toBe(503);
});

it("lets only the leader enable a muted room without issuing any grant", async () => {
  const { enablePartyVoice } = await import("./party/settings");
  const other = String(new mongoose.Types.ObjectId());
  await Party.updateOne({ _id: room }, { voiceEnabled: false });
  expect((await enablePartyVoice(room, other)).status).toBe(403);
  expect((await Party.findById(room))?.voiceEnabled).toBe(false);
  expect(await enablePartyVoice(room, subject)).toMatchObject({
    status: 200, party: { voiceEnabled: true, nativeVoice: true },
  });
  expect(outgoing).not.toHaveBeenCalled();
  await Party.updateOne({ _id: room }, { status: "ended" });
  expect((await enablePartyVoice(room, subject)).status).toBe(400);
}, 30000);
