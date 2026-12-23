import { createHmac, createHash } from "node:crypto";
import { beforeAll, beforeEach, afterAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import sharp from "sharp";
import User from "@/lib/models/User";
import Notification from "@/lib/models/Notification";
import ModeratorAuditLog from "@/lib/models/ModeratorAuditLog";
import { GET as view } from "@/app/api/avatars/[userId]/route";
import { DELETE as remove } from "@/app/api/admin/users/[id]/avatar/route";
import { GET as account } from "@/app/api/library/token/route";
import LauncherCredential from "@/lib/models/LauncherCredential";
import { hashLauncherToken } from "@/lib/library";
import { POST as verify } from "@/app/api/auth/verify/route";
import { issuePictureTicket } from "@/lib/pictureTicket";
import { PATCH } from "./route";

const login = vi.hoisted(() => ({ id: "" }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth/next", () => ({ getServerSession: async () => login.id ?
  { user: { id: login.id, role: "admin", username: "Reviewer" } } : null }));
vi.mock("@/lib/db", () => ({ default: async () => mongoose }));

let mongo: MongoMemoryReplSet, owner: string, admin: string, image: File;
const url = "https://playbound.test/api/auth/profile";
const request = vi.fn();
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Notification.init(), ModeratorAuditLog.init()]);
  admin = String((await User.create({ username: "Reviewer", email: "admin@example.invalid", role: "admin", password: "test" }))._id);
  const png = await sharp({ create: { width: 512, height: 400, channels: 3, background: "#2390aa" } }).png().withMetadata().toBuffer();
  image = new File([new Uint8Array(png)], "original.png", { type: "image/png" });
  vi.stubEnv("NUCLEAS_ROUNDUP_SECRET", "test");
  vi.stubGlobal("fetch", request);
}, 120000);

beforeEach(async () => {
  await User.deleteMany({ role: "user" });
  await Notification.deleteMany({});
  owner = String((await User.create({ username: "Player", email: "player@example.invalid", password: "test" }))._id);
  login.id = owner;
  request.mockReset().mockImplementation((_, { body }) => Response.json({
    verdict: "SAFE", sha256: createHash("sha256").update(Buffer.from(body, "base64")).digest("hex"),
  }));
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await mongoose.disconnect();
  await mongo?.stop();
});

function upload(username = "Player", file = image) {
  const body = new FormData();
  body.set("username", username);
  body.set("picture", file);
  body.set("position", "20");
  return PATCH(new Request(url, { method: "PATCH", body }));
}
const publicImage = (path: string) => view(new Request(new URL(path, url)), { params: Promise.resolve({ userId: owner }) });
const moderate = (path: string) => remove(new Request(url + "?" + path.split("?")[1], { method: "DELETE" }), { params: Promise.resolve({ id: owner }) });

it("rejects unauthenticated, cross-site, oversized, invalid, and conflicting edits before screening", async () => {
  login.id = "";
  expect((await upload()).status).toBe(401);
  login.id = owner;
  expect((await PATCH(new Request(url, { method: "PATCH", headers: { origin: "https://other.test" } }))).status).toBe(403);
  expect((await upload("Player", new File(["bad"], "fake.jpg", { type: "image/jpeg" }))).status).toBe(422);
  expect((await upload("Player", new File([new Uint8Array(4_000_001)], "big.png"))).status).toBe(413);
  expect((await upload("reviewer")).status).toBe(409);
  expect(request).not.toHaveBeenCalled();
});

it("signs only the final crop and publishes those exact bytes with the new name", async () => {
  const response = await upload("Racer");
  expect(response.status).toBe(200);
  const { image: path } = await response.json();
  const [endpoint, { headers, body, redirect }] = request.mock.calls[0];
  expect(endpoint).toBe("https://nucleas.app/api/webhooks/playbound-avatar");
  expect(redirect).toBe("error");
  const signed = headers["x-nucleas-timestamp"] + ".POST./api/webhooks/playbound-avatar." + body;
  expect(headers["x-nucleas-signature"]).toBe(createHmac("sha256", "test").update(signed).digest("hex"));
  const bytes = Buffer.from(body, "base64");
  const meta = await sharp(bytes).metadata();
  expect(meta).toMatchObject({ width: 320, height: 320, format: "webp" });
  expect(meta.exif).toBeUndefined();
  expect(Buffer.from(await (await publicImage(path)).arrayBuffer())).toEqual(bytes);
  expect(await User.findById(owner).lean()).toMatchObject({ username: "Racer", usernameNormalized: "racer" });
  expect(await User.findById(owner).lean()).not.toHaveProperty("avatarBytes");
});

it("keeps both old fields on rejection, timeout, wrong digest, or missing credentials", async () => {
  const { image: path } = await (await upload()).json();
  request.mockImplementationOnce((_, { body }) => Response.json({
    verdict: "BLOCK", sha256: createHash("sha256").update(Buffer.from(body, "base64")).digest("hex"),
  })).mockRejectedValueOnce(new Error("Timeout")).mockResolvedValueOnce(Response.json({ verdict: "SAFE", sha256: "wrong" }));
  for (const status of [422, 503, 503]) expect((await upload("Racer")).status).toBe(status);
  vi.stubEnv("NUCLEAS_ROUNDUP_SECRET", "");
  expect((await upload("Racer")).status).toBe(503);
  vi.stubEnv("NUCLEAS_ROUNDUP_SECRET", "test");
  expect(await User.findById(owner).lean()).toMatchObject({ username: "Player", image: path });
  expect(await Notification.countDocuments()).toBe(0);
});

it("protects replacement pictures and commits a removal with exactly one notification and audit entry", async () => {
  const first = (await (await upload()).json()).image;
  expect((await moderate(first)).status).toBe(403);
  const current = (await (await upload()).json()).image;
  login.id = admin;
  expect((await moderate(first)).status).toBe(409);
  expect((await publicImage(first)).status).toBe(404);
  const fail = vi.spyOn(Notification, "create").mockRejectedValueOnce(new Error("unavailable"));
  expect((await moderate(current)).status).toBe(500);
  fail.mockRestore();
  expect((await publicImage(current)).status).toBe(200);
  expect((await moderate(current)).status).toBe(200);
  expect((await moderate(current)).status).toBe(409);
  expect((await publicImage(current)).status).toBe(404);
  expect(await User.findById(owner).select("+avatarBytes").lean()).not.toHaveProperty("avatarBytes");
  expect(await Notification.countDocuments()).toBe(1);
  expect(await Notification.findOne({ userId: owner }).lean()).toMatchObject({
    type: "profile_picture_removed", href: "/profile?edit=1", readAt: null, body: expect.stringContaining("inappropriate"),
  });
  expect(await ModeratorAuditLog.countDocuments({ actorId: admin, targetId: owner, action: "avatar_removed" })).toBe(1);
});

it("allows self removal and username-only changes without screening or notifying", async () => {
  const { image: path } = await (await upload()).json();
  const body = new FormData();
  body.set("username", "Player");
  body.set("removePicture", "1");
  expect((await PATCH(new Request(url, { method: "PATCH", body }))).status).toBe(200);
  expect((await publicImage(path)).status).toBe(404);
  expect((await PATCH(new Request(url, { method: "PATCH", body: JSON.stringify({ username: "Pilot" }) }))).status).toBe(200);
  expect(request).toHaveBeenCalledTimes(1);
  expect(await Notification.countDocuments()).toBe(0);
});

it("saves a crafted picture without screening and drops the old photo", async () => {
  const { image: photo } = await (await upload()).json();
  const choose = (preset: string, extra: Record<string, string> = {}, headers = {}) => {
    const body = new FormData();
    for (const [key, value] of Object.entries({ preset, ...extra })) body.set(key, value);
    return PATCH(new Request(url, { method: "PATCH", body, headers }));
  };
  const response = await choose("fox");
  expect(await response.json()).toMatchObject({ success: true, username: "Player", image: "/avatars/fox.svg" });
  expect((await publicImage(photo)).status).toBe(404);
  expect(await User.findById(owner).select("+avatarBytes").lean()).not.toHaveProperty("avatarBytes");
  expect(request).toHaveBeenCalledTimes(1);
  expect((await choose("../fox")).status).toBe(400);
  expect((await choose("not-a-picture")).status).toBe(400);
  expect((await choose("cat", { removePicture: "1" })).status).toBe(400);
  expect((await choose("cat", {}, { origin: "https://other.test" })).status).toBe(403);
  expect(await User.findById(owner).lean()).toMatchObject({ image: "/avatars/fox.svg" });
});

it("lets the launcher change only its own account's picture", async () => {
  login.id = "";
  const token = "launcher-token";
  await LauncherCredential.create({ userId: owner, tokenHash: hashLauncherToken(token) });
  await LauncherCredential.create({ userId: owner, tokenHash: hashLauncherToken("game-token"), client: "game:example" });
  const send = (bearer: string, set: Record<string, string>) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(set)) body.set(key, value);
    return PATCH(new Request(url, { method: "PATCH", body, headers: { authorization: `Bearer ${bearer}` } }));
  };
  expect((await send("wrong", { preset: "fox" })).status).toBe(401);
  expect((await send("game-token", { preset: "fox" })).status).toBe(401);
  expect((await send(token, { preset: "fox" })).status).toBe(200);
  expect(await User.findById(owner).lean()).toMatchObject({ username: "Player", image: "/avatars/fox.svg" });
  expect(await (await account(new Request(url, { headers: { authorization: `Bearer ${token}` } }))).json())
    .toMatchObject({ connected: true, image: "/avatars/fox.svg" });
  expect((await send(token, { removePicture: "1" })).status).toBe(200);
  expect((await User.findById(owner).lean())?.image ?? null).toBeNull();
  expect((await send(token, {})).status).toBe(400);
});

it("cannot restore a picture removed during an in-flight scan", async () => {
  const { image: path } = await (await upload()).json();
  request.mockImplementationOnce(async (_, { body }) => {
    login.id = admin;
    const result = await moderate(path);
    login.id = owner;
    if (!result.ok) throw new Error("removal failed");
    return Response.json({ verdict: "SAFE", sha256: createHash("sha256").update(Buffer.from(body, "base64")).digest("hex") });
  });
  expect((await upload("Racer")).status).toBe(409);
  expect((await publicImage(path)).status).toBe(404);
  expect(await User.findById(owner).lean()).toMatchObject({ username: "Player" });
  expect(await Notification.countDocuments({ userId: owner })).toBe(1);
});

it("lets a newly confirmed account choose one picture before signing in", async () => {
  vi.stubEnv("NEXTAUTH_SECRET", "secret");
  const token = "confirm";
  const fields = {
    emailVerified: false, verificationTokenHash: createHash("sha256").update(token).digest("hex"),
    verificationTokenExpires: new Date(Date.now() + 60_000),
  };
  await User.updateOne({ _id: owner }, fields);
  const confirm = async () => (await verify(new Request("https://playbound.test/api/auth/verify", {
    method: "POST", body: JSON.stringify({ token, email: "player@example.invalid" }),
  }))).json();
  const { pictureTicket, username } = await confirm();
  expect(username).toBe("Player");
  expect(await confirm()).toEqual({ success: true, alreadyVerified: true });

  // Someone else is signed in on this browser; their account must not change.
  login.id = admin;
  const send = (set: Record<string, string>, ticket = pictureTicket) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(set)) body.set(key, value);
    return PATCH(new Request(url, { method: "PATCH", body, headers: { "x-picture-ticket": ticket } }));
  };
  expect((await send({ preset: "fox" }, pictureTicket.replace(owner, admin))).status).toBe(401);
  expect((await send({ preset: "fox" }, issuePictureTicket(owner, Date.now() - 2 * 60 * 60 * 1000)!)).status).toBe(401);
  expect((await send({ username: "Racer", preset: "fox" })).status).toBe(403);
  expect((await send({ username: "Racer" })).status).toBe(403);
  expect((await send({ preset: "fox" })).status).toBe(200);
  expect((await send({ preset: "cat" })).status).toBe(403);
  expect(await User.findById(owner).lean()).toMatchObject({ username: "Player", image: "/avatars/fox.svg" });
  expect((await User.findById(admin).lean())?.image).toBeNull();
});
