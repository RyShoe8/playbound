import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { PUT } from "@/app/api/admin/connect/game-servers/community-hosting/profile/[key]/route";
import { communitySlotCap, managedRoomSettings, hasSettingsDrift } from "./reconcile";

const key = "battlefield-1943:reborn";
const recipe = "battlefield-1943-reborn";
const defaults = { maxPlayersPerServer: 12, botFillPercent: 50 };
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminSession: async () => ({ session: { user: { id: "admin" } } }),
}));
vi.mock("./loadRotationCatalog", () => ({
  loadRotationCatalog: async () => new Map([
    ["battlefield-1943:reborn", { recipeSlug: "battlefield-1943-reborn", ready: true }],
    ["openra:base", { recipeSlug: "openra", ready: true }],
  ]),
}));
vi.mock("@/lib/gameHost/client", () => ({
  fetchGameHostHealth: async () => ({ configured: false }),
}));

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "community-slot-test" });
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

function save(body: object, profileKey = key) {
  return PUT(new Request("http://localhost/", { method: "PUT", body: JSON.stringify(body) }),
    { params: Promise.resolve({ key: profileKey }) });
}
const enable = {
  enabled: true, rotationEligible: true, weight: 4, queryKind: "agent-local", queryVerified: true,
  joinVerified: false, verification: "testing", blockedReason: null,
  minimumOnlineMinutes: null, idleMinutes: null, cooldownMinutes: null,
};

it("saves a limit at enrollment, changes only the selected edition, then restores inheritance", async () => {
  const sibling = await CommunityServerProfile.create({
    key: "battlefield-1943:base", gameSlug: "battlefield-1943", recipeSlug: recipe,
    enabled: true, maxPlayersOverride: 8,
  });
  expect((await save({ ...enable, maxPlayersOverride: 20 })).status).toBe(200);
  const find = () => CommunityServerProfile.findOne({ key }).lean();
  expect(await find()).toMatchObject({ maxPlayersOverride: 20, enabled: true });
  expect((await save({ maxPlayersOverride: 24 })).status).toBe(200);
  const updated = await find();
  expect(updated).toMatchObject({ maxPlayersOverride: 24, enabled: true, weight: 4, queryVerified: true });
  const target = managedRoomSettings(recipe, defaults, updated);
  expect(target).toEqual({ maxPlayers: 24, botFill: 12 });
  expect(hasSettingsDrift(target, {maxPlayers: 12, botFill: 6}, {})).toBe(true);
  expect(managedRoomSettings(recipe, defaults, await CommunityServerProfile.findById(sibling._id).lean()))
    .toEqual({ maxPlayers: 8, botFill: 4 });
  expect((await save({ maxPlayersOverride: null })).status).toBe(200);
  expect(managedRoomSettings(recipe, defaults, await find())).toEqual({ maxPlayers: 12, botFill: 6 });
  expect(managedRoomSettings(recipe, { maxPlayersPerServer: 16 }, await find())?.maxPlayers).toBe(16);
});

it("rejects invalid limits and stale saves without creating or enabling a profile", async () => {
  await CommunityServerProfile.deleteMany({ key });
  expect((await save({ ...enable, maxPlayersOverride: 25 })).status).toBe(400);
  expect((await save({ ...enable, maxPlayersOverride: 12 }, "openra:base")).status).toBe(400);
  expect((await save({ maxPlayersOverride: 20 })).status).toBe(409);
  expect(await CommunityServerProfile.countDocuments({key})).toBe(0);
  expect((await save({ ...enable, maxPlayersOverride: 16 })).status).toBe(200);
  for (const value of [1, 2.5, 25, 65, "12"]) {
    expect((await save({ maxPlayersOverride: value })).status).toBe(400);
  }
  expect((await save({ enabled: false })).status).toBe(200);
  expect((await save({ maxPlayersOverride: 18 })).status).toBe(409);
  expect(await CommunityServerProfile.findOne({key}).lean()).toMatchObject({enabled:false,maxPlayersOverride:16});
});

it("caps overrides at the current recipe limit and skips unsupported servers", () => {
  expect(communitySlotCap(recipe)).toBe(24);
  expect(managedRoomSettings(recipe, defaults, {maxPlayersOverride: 32})?.maxPlayers).toBe(24);
  expect(managedRoomSettings("openra", defaults, {maxPlayersOverride: 10})).toBeUndefined();
});
