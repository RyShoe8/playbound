import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { POST as invite } from "@/app/api/parties/[id]/invite/route";
import { POST as send } from "@/app/api/play-invites/route";
import { POST as respond } from "@/app/api/play-invites/[id]/route";
import { POST as join } from "@/app/api/parties/[id]/join/route";
import { listPlayInvitesForUser, sendPlayInvite } from "./invites";
import ActivePartyMembership from "@/lib/models/ActivePartyMembership";
import Notification from "@/lib/models/Notification";
import PlayInvite from "@/lib/models/PlayInvite";
import Friend from "@/lib/models/Friend";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";

const host = String(new Types.ObjectId());
const guest = String(new Types.ObjectId());
let viewer = host;
let database: MongoMemoryServer;
vi.mock("@/lib/db", () => ({
  default: async () => {
    if (mongoose.connection.name !== "party_invite_test") throw Error("Test database required");
  }
}));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => viewer }));
vi.mock("@/lib/catalog", async original => ({
  ...(await original<object>()),
  getGame: async (slug: string) => ({ slug, title: "Demo", multiplayer: true, launchMethods: [] }),
}));
vi.mock("@/lib/discord/pings.server", () => ({ notifyLeaderOfArrival: vi.fn() }));
vi.mock("@/lib/realtime/partyVersion", () => ({ bumpPartyVersion: vi.fn() }));

beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri("party_invite_test"));
  await Promise.all([Notification.init(), PlayInvite.init(), Party.init(), ActivePartyMembership.init()]);
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await database?.stop();
});

beforeEach(async () => {
  viewer = host;
  vi.restoreAllMocks();
  for (const model of [Party, PlayInvite, Notification, Friend, User, ActivePartyMembership]) await model.deleteMany({});
  await User.collection.insertMany([host, guest].map((id, i) => ({
    _id: new Types.ObjectId(id), username: "Player" + i, email: id + "@example.invalid",
  })));
  await Friend.create({ requesterId: host, recipientId: guest, status: "accepted" });
});

async function room(leader = host) {
  const doc = await Party.create({
    leaderId: leader, members: [{ userId: leader, role: "leader" }], status: "forming",
    gameSlug: "demo", editionSlug: "blue", visibility: "invite_only", maxSize: 4,
  });
  return String(doc._id);
}
function request(body: object) {
  return new Request("https://playbound.club/api/test", { method: "POST", body: JSON.stringify(body) });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

async function deliver(id: string) {
  viewer = host;
  const result = await invite(request({ friendIds: [guest, guest] }), ctx(id));
  return (await result.json()).results;
}

it("keeps two rooms and an existing direct invitation distinct and retries without notifying twice", async () => {
  const first = await room();
  const sent = await sendPlayInvite({ senderId: host, recipientId: guest, gameSlug: "demo", editionSlug: "blue" });
  expect(sent.status).toBe(201);
  expect(await deliver(first)).toEqual([{ recipientId: guest, status: 201 }]);
  await Party.updateOne({ _id: first }, { $set: { status: "ended" } });
  const second = await room();
  for (let i = 0; i < 2; i++)expect(await deliver(second)).toEqual([{ recipientId: guest, status: 201 }]);
  expect(await PlayInvite.countDocuments()).toBe(3);
  expect(await Notification.countDocuments({ type: "play_invite" })).toBe(1);
  const alerts = await Notification.find({ type: "party_invite" }).lean();
  expect(alerts).toHaveLength(2);
  for (const alert of alerts) {
    const grant = await PlayInvite.findById(alert.meta.partyInviteId).lean();
    expect(String(grant?.partyId)).toBe(alert.meta.partyId);
    expect(grant?.editionSlug).toBe("blue");
    expect(alert.meta.expiresAt).toBe(grant?.expiresAt.toISOString());
  }
});

it("reports a failed delivery and repairs only the missing notification on retry", async () => {
  const id = await room();
  vi.spyOn(Notification, "updateOne").mockRejectedValueOnce(Error("Delivery interrupted"));
  expect(await deliver(id)).toMatchObject([{ status: 500, recipientId: guest }]);
  expect(await Notification.countDocuments()).toBe(0);
  expect(await deliver(id)).toEqual([{ recipientId: guest, status: 201 }]);
  expect(await PlayInvite.countDocuments()).toBe(1);
  expect(await Notification.countDocuments()).toBe(1);
});

it("rejects an expired invitation before leaving the current party, without waiting for the sweep", async () => {
  const current = await room(guest), target = await room();
  await deliver(target);
  await PlayInvite.updateOne({ partyId: target }, { $set: { expiresAt: new Date(0) } });
  viewer = guest;
  expect(await listPlayInvitesForUser(guest)).toEqual([]);
  expect(await PlayInvite.countDocuments({ status: "pending" })).toBe(1);
  const response = await join(request({}), ctx(target));
  expect(response.status).toBe(403);
  expect(await Party.exists({ _id: current, "members.userId": guest, status: "forming" })).toBeTruthy();
});

it("keeps a refused invitation pending and returns the correct room on successful retry", async () => {
  const id = await room();
  await deliver(id);
  const grant = await PlayInvite.findOne({ partyId: id }).lean();
  const key = ctx(String(grant?._id));
  viewer = guest;
  await Party.updateOne({ _id: id }, { $set: { status: "launching" } });
  const refused = await respond(request({ action: "accept" }), key);
  expect(refused.status).toBe(403);
  expect(await PlayInvite.countDocuments({ partyId: id, status: "pending" })).toBe(1);
  expect(await Notification.countDocuments({ type: "play_invite_accepted" })).toBe(0);
  await Party.updateOne({ _id: id }, { $set: { status: "forming" } });
  const accepted = await respond(request({ action: "accept" }), key);
  expect(await accepted.json()).toMatchObject({ party: { id }, invite: { status: "accepted", editionSlug: "blue" } });
  expect(await Party.exists({ _id: id, "members.userId": guest })).toBeTruthy();
  expect(await Notification.countDocuments({ type: "party_invite", "meta.inviteStatus": "accepted" })).toBe(1);
});

it("resolves the ordinary Join button without consuming an invitation to another room", async () => {
  const second = await room();
  await deliver(second);
  await Party.updateOne({ _id: second }, { $set: { status: "ended" } });
  const first = await room();
  await deliver(first);
  viewer = guest;
  expect((await join(request({}), ctx(first))).status).toBe(200);
  expect(await PlayInvite.countDocuments({ partyId: first, status: "accepted" })).toBe(1);
  expect(await Notification.countDocuments({ "meta.partyId": first, "meta.inviteStatus": "accepted", readAt: { $ne: null } })).toBe(1);
  expect(await PlayInvite.countDocuments({ partyId: second, status: "pending" })).toBe(1);
  expect(await Notification.countDocuments({ "meta.partyId": second, readAt: null })).toBe(1);
});

it("declining a party invitation closes its notice and removes access to the invite-only room", async () => {
  const id = await room();
  await deliver(id);
  const notice = await Notification.findOne({ type: "party_invite" }).lean();
  viewer = guest;
  expect((await respond(request({ action: "decline" }), ctx(notice!.meta.partyInviteId))).status).toBe(200);
  expect(await Notification.countDocuments({ "meta.partyId": id, "meta.inviteStatus": "declined" })).toBe(1);
  expect((await join(request({}), ctx(id))).status).toBe(403);
});

it("allows an invited player into an invite-only lobby before the game is chosen", async () => {
  const id = await room();
  await Party.updateOne({ _id: id }, { $set: { gameSlug: "", editionSlug: null } });
  expect(await deliver(id)).toEqual([{ recipientId: guest, status: 201 }]);
  expect(await listPlayInvitesForUser(guest)).toEqual([]);
  const notice = await Notification.findOne({ type: "party_invite" }).lean();
  expect(notice?.href).toBe("/party/" + id);
  viewer = guest;
  expect((await join(request({}), ctx(id))).status).toBe(200);
  await expect(PlayInvite.create({ senderId: host, recipientId: guest, expiresAt: new Date() })).rejects.toThrow(/gameSlug/);
});

it("handles simultaneous retries of a single invitation", async () => {
  const id = await room();
  const results = await Promise.all(Array.from({ length: 5 }, () => deliver(id)));
  expect(results.every(([r]) => r.status === 201)).toBe(true);
  expect(await PlayInvite.countDocuments({ partyId: id })).toBe(1);
  expect(await Notification.countDocuments({ type: "party_invite" })).toBe(1);
});

it("keeps one live invitation through repeated bursts, before and after a cancellation or expiry", async () => {
  const burst = (id: string) => Promise.all(Array.from({ length: 20 }, () => deliver(id)));
  for (let round = 0; round < 5; round++) {
    const id = await room(String(new Types.ObjectId()));
    await Party.updateOne({ _id: id }, { $push: { members: { userId: host, role: "member" } } });
    for (const [index, close] of [{ status: "cancelled" }, { expiresAt: new Date(0) }, null].entries()) {
      const results = await burst(id);
      expect(results.every(([r]) => r.status === 201)).toBe(true);
      expect(await PlayInvite.countDocuments({ partyId: id, status: "pending", expiresAt: { $gt: new Date() } })).toBe(1);
      expect(await PlayInvite.countDocuments({ partyId: id })).toBe(index + 1);
      expect(await Notification.countDocuments({ "meta.partyId": id })).toBe(index + 1);
      if (close) await PlayInvite.updateMany({ partyId: id, status: "pending" }, { $set: close });
    }
  }
}, 30000);

it("rejects malformed recipients and build selections before creating invitations", async () => {
  const id = await room();
  const malformed = { slug: "demo" };
  expect((await invite(request({ friendIds: [guest, malformed] }), ctx(id))).status).toBe(400);
  for (const field of ["editionSlug", "modSlug"]) {
    const response = await send(request({ recipientId: guest, gameSlug: "demo", [field]: malformed }));
    expect(response.status).toBe(400);
  }
  expect(await PlayInvite.countDocuments()).toBe(0);
  expect(await Notification.countDocuments()).toBe(0);
});

it("lets only the sender cancel a pending invitation and permits a fresh invitation afterwards", async () => {
  const id = await room();
  await deliver(id);
  const original = await Notification.findOne({ type: "party_invite" }).lean();
  const key = ctx(original!.meta.partyInviteId);
  viewer = guest;
  expect((await respond(request({ action: "cancel" }), key)).status).toBe(403);
  viewer = host;
  expect((await respond(request({ action: "cancel" }), key)).status).toBe(200);
  viewer = guest;
  expect((await join(request({}), ctx(id))).status).toBe(403);
  await deliver(id);
  expect(await Notification.countDocuments({ "meta.partyId": id, "meta.inviteStatus": "cancelled" })).toBe(1);
  expect(await PlayInvite.countDocuments({ partyId: id, status: "pending" })).toBe(1);
  viewer = guest;
  expect((await join(request({}), ctx(id))).status).toBe(200);
});
