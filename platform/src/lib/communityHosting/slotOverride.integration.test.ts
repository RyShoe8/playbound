import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { PUT } from "@/app/api/admin/connect/game-servers/community-hosting/profile/[key]/route";
import { communitySlotCap, communitySlotOptions, managedRoomSettings, hasSettingsDrift } from "./reconcile";

const key = "battlefield-1943:reborn";
const recipe = "battlefield-1943-reborn";
const defaults = { maxPlayersPerServer: 12, botFillPercent: 50 };
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminSession: async () => ({ session: { user: { id: "admin" } } }),
}));
vi.mock("./loadRotationCatalog", () => ({
  loadRotationCatalog: async () => new Map([
    ["battlefield-1943:reborn", { recipeSlug: "battlefield-1943-reborn", gameMaxPlayers: 24, ready: true }],
    ["openarena:base", { recipeSlug: "openarena", gameMaxPlayers: 16, ready: true }],
    ["valheim:base", { recipeSlug: "valheim", ready: true }],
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

it("accepts only the fixed Valheim size and repairs stale settings at runtime", async () => {
  const profile = "valheim:base";
  expect(communitySlotOptions("valheim", communitySlotCap("valheim"))).toEqual([10]);
  expect((await save({ ...enable, maxPlayersOverride: 8 }, profile)).status).toBe(400);
  expect((await save({ ...enable, maxPlayersOverride: 10 }, profile)).status).toBe(200);
  expect((await save({ maxPlayersOverride: 4 }, profile)).status).toBe(400);
  expect(managedRoomSettings("valheim", { maxPlayersPerServer: 6 })?.maxPlayers).toBe(10);
  expect(managedRoomSettings("valheim", defaults, { maxPlayersOverride: 4 })?.maxPlayers).toBe(10);
});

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
  for (const size of [32,64]) {
    expect((await save({ maxPlayersOverride: size })).status).toBe(200);
    expect(managedRoomSettings(recipe, defaults, await find())).toEqual({maxPlayers:size, botFill:size/2});
  }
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
  for (const value of [1, 2.5, 25, 31, 33, 63, 65, "12"]) {
    expect((await save({ maxPlayersOverride: value })).status).toBe(400);
  }
  expect((await save({ enabled: false })).status).toBe(200);
  expect((await save({ maxPlayersOverride: 18 })).status).toBe(409);
  expect(await CommunityServerProfile.findOne({key}).lean()).toMatchObject({enabled:false,maxPlayersOverride:16});
});

it("checks the dedicated cap on enrollment and edits even if the normal match is smaller", async () => {
  const profile = "openarena:base";
  expect((await save({ ...enable, maxPlayersOverride: 65 }, profile)).status).toBe(400);
  expect((await save({ ...enable, maxPlayersOverride: 32 }, profile)).status).toBe(200);
  expect((await save({ maxPlayersOverride: 64 }, profile)).status).toBe(200);
  expect((await save({ maxPlayersOverride: 65 }, profile)).status).toBe(400);
  expect(await CommunityServerProfile.findOne({key:profile}).lean()).toMatchObject({ maxPlayersOverride: 64 });
});

it("honors server limits even when the match size differs or is absent", () => {
  expect(managedRoomSettings("barotrauma", defaults, { gameMaxPlayers: 20, maxPlayersOverride: 32 })?.maxPlayers).toBe(16);
  expect(communitySlotCap("barotrauma", 12)).toBe(16);
  expect(communitySlotCap("openttd", 255)).toBe(64);
  expect(communitySlotCap("openarena", null)).toBe(64);
  expect(communitySlotCap("deus-ex-goty-edition", null)).toBe(8);
  expect(communitySlotCap("teeworlds", 64)).toBe(16);
  expect(communitySlotCap("trackmania", null)).toBeNull();
  expect(managedRoomSettings("trackmania", defaults, {maxPlayersOverride: 55})?.maxPlayers).toBe(12);
});

it.each([
  ["counter-strike-2",10,64],
  ["openarena",16,64],
  ["unvanquished",32,64],
  ["star-wars-jedi-knight-ii",12,32],
  ["wolfenstein-enemy-territory",20,64],
  ["team-fortress-2",24,32],
  ["goldeneye-source",16,32],
  ["mindustry",32,64],
] as const)("uses %s server capacity instead of a regular match size", (slug, gameMaxPlayers, maxPlayers) => {
  expect(communitySlotCap(slug, gameMaxPlayers)).toBe(maxPlayers);
  expect(managedRoomSettings(slug, defaults, { gameMaxPlayers })?.maxPlayers).toBe(12);
  expect(managedRoomSettings(slug, defaults, { gameMaxPlayers, maxPlayersOverride:maxPlayers })?.maxPlayers).toBe(maxPlayers);
});

it("caps overrides at the current recipe limit and skips unsupported servers", () => {
  expect(communitySlotCap(recipe,24)).toBe(64);
  expect(communitySlotOptions(recipe,64)).toEqual([...Array.from({length:23},(_,i)=>i+2),32,64]);
  for(const [global,expected] of [[12,12],[24,24],[25,24],[31,24],[32,32],[33,32],[63,32],[64,64]]) {
    expect(managedRoomSettings(recipe, {maxPlayersPerServer:global}, {gameMaxPlayers:24})).toEqual({maxPlayers:expected,botFill:expected/2});
  }
  expect(managedRoomSettings("openra", defaults, {maxPlayersOverride: 10})).toBeUndefined();
});
