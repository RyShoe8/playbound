import { requestManagedHostRoom } from "@/lib/gameHost/client";
/**
 * PlayBound Dedicated 1.0 acceptance cases that do not need billing, against a
 * real (in-memory) MongoDB so the atomic slot accounting is exercised for real.
 * The game-host agent is faked: it records rooms and can be told to fail.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const rooms = new Map<string, { roomId: string; host: string; port: number; communityServerId: string }>();
let failNextStart = false;
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/gameHost/client", () => ({
  requestManagedHostRoom: vi.fn(async (opts: { communityServerId: string; settings?: { maxPlayers?: number } }) => {
    if (failNextStart) {
      failNextStart = false;
      return { status: "failed", error: "spawn failed" };
    }
    rooms.set(opts.communityServerId, { roomId: `room-${opts.communityServerId}`, host: "1.2.3.4", port: 27000, communityServerId: opts.communityServerId });
    return { status: "running" };
  }),
  stopManagedHostRoom: vi.fn(async (id: string) => {
    rooms.delete(id);
    return { ok: true };
  }),
  listManagedHostRooms: vi.fn(async () => ({ ok: true, rooms: [...rooms.values()], jobs: {} })),
}));
vi.mock("@/lib/communityHosting/playerQuery", () => ({
  managedQueryKind: () => null,
  queryManagedOccupancy: async () => null,
}));

import CommunityServer from "@/lib/models/CommunityServer";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import { createServer, deleteServer, offeredGames, startServer, stopServer, updateServer } from "./servers";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { reconcileAllocations } from "./entitlement";
import { reconcileDedicatedServers } from "./reconcile";
import { saveTier, getTier } from "./tier";

let mongo: MongoMemoryServer;
const userId = new Types.ObjectId().toString();
let subId: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "dedicated-hosting-test" });
  const tier = await getTier();
  // Make every default game creatable in the test region.
  await saveTier("basic", { games: tier.games.map((g) => ({ ...g, enabled: true })) });
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  rooms.clear();
  await CommunityServer.deleteMany({});
  await DedicatedSubscription.deleteMany({});
  const sub = await DedicatedSubscription.create({ userId, tier: "basic", regionKey: "us-central", slotCapacity: 16 });
  subId = String(sub._id);
});

async function make(profileKey: string, slots: number, name = `${profileKey} ${slots}`) {
  const r = await createServer(userId, { profileKey, slots, name });
  if ("error" in r) throw new Error(r.error);
  return String(r.server._id);
}
const used = async () => Number((await DedicatedSubscription.findById(subId).lean())?.allocatedSlots);

describe("PlayBound Dedicated Basic slot pool", () => {
  it("offers ready editions and blocked community games without offering offline Re-Volt", async () => {
    await CatalogGame.collection.insertMany([
      { slug: "deus-ex-goty-edition", title: "Deus Ex GOTY", maxPlayers: 1 },
      { slug: "openra", title: "OpenRA", maxPlayers: 8 },
      { slug: "warzone-2100", title: "Warzone 2100", maxPlayers: 8 },
      { slug: "bombsquad", title: "BombSquad", maxPlayers: 8 },
      { slug: "mindustry", title: "Mindustry", maxPlayers: 8 },
      { slug: "openhv", title: "OpenHV", maxPlayers: 8 },
      { slug: "teeworlds", title: "Teeworlds", maxPlayers: 8 },
      { slug: "re-volt-rvgl", title: "Re-Volt (RVGL)", maxPlayers: 4 },
    ]);
    await Edition.collection.insertMany([
      { gameSlug: "openra", slug: "combined-arms", name: "Combined Arms", status: "active", visibility: "public" },
      { gameSlug: "openra", slug: "ra2", name: "Hidden", status: "active", visibility: "hidden" },
      { gameSlug: "openra", slug: "singleplayer-mod", name: "Singleplayer Mod", status: "active", visibility: "public" },
      { gameSlug: "deus-ex-goty-edition", slug: "playbound-hx-coop", name: "HX Co-op", status: "active", visibility: "public" },
    ]);
    const communityBlockedSlugs = ["bombsquad", "mindustry", "openhv", "teeworlds", "warzone-2100"];
    await CommunityServerProfile.collection.insertMany(communityBlockedSlugs.map((slug) => ({ key: `${slug}:base`, gameSlug: slug, verification: "blocked" })));
    const tier = await getTier();
    const withHx = await saveTier("basic", { games: [
      ...tier.games,
      ...["openhv", "teeworlds"].map((slug) => ({ ...tier.games[0], profileKey: `${slug}:base`, enabled: true, newServerCreationEnabled: true, existingServerStartEnabled: true })),
      { ...tier.games[0], profileKey: "deus-ex-goty-edition:playbound-hx-coop", enabled: true, newServerCreationEnabled: true, existingServerStartEnabled: true },
    ] });
    const offered = await offeredGames(withHx, "us-central", 4);
    const keys = offered.map((game) => game.profileKey);
    expect(keys).toContain("openra:combined-arms");
    expect(keys).not.toContain("openra:singleplayer-mod");
    const stale = {...withHx, games:[...withHx.games, {...withHx.games[0], profileKey:"openra:ra2", enabled:true, newServerCreationEnabled:true}]};
    expect((await offeredGames(stale, "us-central", 4)).some(g => g.profileKey === "openra:ra2")).toBe(false);
    expect(keys).toContain("deus-ex-goty-edition:playbound-hx-coop");
    for (const slug of communityBlockedSlugs) expect(keys).toContain(`${slug}:base`);
    expect(keys).not.toContain("re-volt-rvgl:base");
    expect(await createServer(userId, { profileKey: "deus-ex-goty-edition:playbound-hx-coop", slots: 4, name: "HX co-op" })).toMatchObject({ status: 201 });
    expect(await createServer(userId, { profileKey: "re-volt-rvgl:base", slots: 4, name: "Offline RVGL" })).toMatchObject({ status: 400 });
    await CatalogGame.deleteMany({ slug: { $in: ["deus-ex-goty-edition", "openra", "re-volt-rvgl", ...communityBlockedSlugs] } });
    await Edition.deleteMany({ gameSlug: { $in: ["deus-ex-goty-edition", "openra"] } });
    await CommunityServerProfile.deleteMany({ key: { $in: communityBlockedSlugs.map((slug) => `${slug}:base`) } });
    await saveTier("basic", { games: tier.games });
  });
  it("limits 16 slots to two simultaneous servers even with free slots", async () => {
    const ids = await Promise.all([1, 2, 3, 4, 5].map((n) => make("xonotic:base", 4, `X ${n}`)));
    const results=await Promise.all(ids.slice(0,4).map(id=>startServer(userId,id)));
    expect(results.filter(r=>"ok" in r&&r.ok)).toHaveLength(2);
    const fifth = await startServer(userId, ids[4]);
    expect(fifth).toMatchObject({ status: 409 });
    expect(await used()).toBe(8);
  });

  it("reuses stopped slots for one 16-slot server, then 8 + 8", async () => {
    const small = await Promise.all([1, 2, 3, 4].map((n) => make("xonotic:base", 4, `S ${n}`)));
    for (const id of small) await startServer(userId, id);
    for (const id of small) await stopServer(userId, id);
    expect(await used()).toBe(0);
    const big = await make("openttd:base", 16);
    expect(await startServer(userId, big)).toMatchObject({ ok: true });
    await stopServer(userId, big);
    const eight = await make("openttd:base", 8);
    for (const id of [eight, await make("openttd:base",8,"Second room")]) expect(await startServer(userId, id)).toMatchObject({ ok: true });
    expect(await used()).toBe(16);
  });

  it("never exceeds the pool when starts race", async () => {
    const a = await make("openttd:base", 12);
    const b = await make("openttd:base", 8);
    const results = await Promise.all([startServer(userId, a), startServer(userId, b)]);
    expect(results.filter((r) => "ok" in r).length).toBe(1);
    expect(await used()).toBeLessThanOrEqual(16);
  });

  it("honors a scheduled downgrade's smaller cap before the next billing period", async () => {
    const eight = await make("openttd:base", 8);
    const extra = await make("xonotic:base", 4);
    expect(await startServer(userId, eight)).toMatchObject({ ok: true });
    await DedicatedSubscription.updateOne({ _id: subId }, { $set: { scheduledChange: {
      targetSlots: 8, stripePriceId: "price_future", monthlyPriceCents: 1299, currency: "usd",
      effectiveAt: new Date(Date.now() + 25 * 24 * 60 * 60_000), requestKey: "test-downgrade", state: "scheduled",
    } } });
    expect(await startServer(userId, extra)).toMatchObject({ status: 409 });
    expect(await used()).toBe(8);
  });

  it("switches games by stopping one and starting another; the first keeps its settings", async () => {
    const openttd = await make("openttd:base", 16, "OpenTTD World");
    await CommunityServer.updateOne({ _id: openttd }, { $set: { settings: { map: "big" } } });
    await startServer(userId, openttd);
    const xonotic = await make("xonotic:base", 16, "Friday Xonotic");
    expect(await startServer(userId, xonotic)).toMatchObject({ status: 409 });
    await stopServer(userId, openttd);
    expect(await startServer(userId, xonotic)).toMatchObject({ ok: true });
    const kept = await CommunityServer.findById(openttd).lean();
    expect(kept?.settings).toEqual({ map: "big" });
  });

  it("releases slots when the host refuses to start the server", async () => {
    const id = await make("xonotic:base", 8);
    failNextStart = true;
    expect(await startServer(userId, id)).toMatchObject({ status: 503 });
    expect(await used()).toBe(0);
  });

  it("renames without changing the permanent identity", async () => {
    const id = await make("xonotic:base", 4, "Old Name");
    const before = await CommunityServer.findById(id).lean();
    await updateServer(userId, id, { name: "New Name" });
    const after = await CommunityServer.findById(id).lean();
    expect(after?.name).toBe("New Name");
    expect(after?.slug).toBe(before?.slug);
  });

  it("limits saved servers to ten and refuses ineligible games and sizes", async () => {
    for (let i = 0; i < 10; i++) await make("xonotic:base", 4, `Saved ${i}`);
    expect(await createServer(userId, { profileKey: "xonotic:base", slots: 4, name: "Eleventh" })).toMatchObject({ status: 409 });
    await CommunityServer.deleteMany({});
    expect(await createServer(userId, { profileKey: "counter-strike-2:base", slots: 4, name: "CS2" })).toMatchObject({ status: 400 });
    expect(await createServer(userId, { profileKey: "bombsquad:base", slots: 17, name: "Too big" })).toMatchObject({ status: 400 });
    expect(await createServer(userId, { profileKey: "xonotic:base", slots: 6, name: "Six slots" })).toMatchObject({ status: 201 });
  });

  it("refuses starts on a suspended subscription and stops its running servers on reconcile", async () => {
    const id = await make("xonotic:base", 8);
    await startServer(userId, id);
    await DedicatedSubscription.updateOne({ _id: subId }, { $set: { status: "suspended" } });
    const other = await make("xonotic:base", 4);
    expect(await startServer(userId, other)).toMatchObject({ status: 403 });
    await reconcileDedicatedServers();
    expect(rooms.has(id)).toBe(false);
    expect(await used()).toBe(0);
    expect((await CommunityServer.findById(id).lean())?.runtimeState).toBe("stopped");
  });

  it("recovers a crashed server without changing its identity", async () => {
    const id = await make("xonotic:base", 8);
    await startServer(userId, id);
    const slug = (await CommunityServer.findById(id).lean())?.slug;
    rooms.delete(id); // crash
    await reconcileDedicatedServers();
    expect(rooms.has(id)).toBe(true);
    const after = await CommunityServer.findById(id).lean();
    expect(after?.slug).toBe(slug);
    expect(after?.desiredState).toBe("running");
    expect(await used()).toBe(8);
  });

  it("repairs a slot total left wrong by a crash", async () => {
    const id = await make("xonotic:base", 8);
    await startServer(userId, id);
    await DedicatedSubscription.updateOne({ _id: subId }, { $set: { allocatedSlots: 3 } });
    expect(await reconcileAllocations()).toBe(1);
    expect(await used()).toBe(8);
  });

  it("only deletes stopped servers", async () => {
    const id = await make("xonotic:base", 4);
    await startServer(userId, id);
    expect(await deleteServer(userId, id)).toMatchObject({ status: 409 });
    await stopServer(userId, id);
    expect(await deleteServer(userId, id)).toMatchObject({ ok: true });
  });
});

describe("private customer provisioning", () => {
  it("offers Valheim only where the plan fits a ten-slot private world", async () => {
    const tier = await getTier();
    const room = async (slots: number, region = "us-central") =>
      (await offeredGames(tier, region, slots)).find(game => game.profileKey === "valheim:base");
    expect(await room(8)).toBeUndefined();
    expect(await room(12)).toMatchObject({ sizes: [10], gameSlug: "valheim" });
    expect(await room(32)).toMatchObject({ sizes: [10] });
    expect(await room(12, "us-east")).toBeUndefined();
  });

  it.each(["rust", "7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded", "valheim", "factorio", "terraria", "xonotic", "counter-strike-2", "team-fortress-2", "barotrauma", "necesse", "space-station-14", "rimworld-together", "core-keeper", "open-fortress", "hypersomnia", "unvanquished", "red-eclipse", "sonic-robo-blast-2-kart", "triplea", "veloren", "dont-starve-together", "unturned"])("keeps %s isolated after a stop and a new start", async game => {
    const profileKey = game === "open-fortress" ? "team-fortress-2:open-fortress" : game === "rimworld-together" ? "rimworld:rimworld-together" : game + ":base";
    const tier = await getTier();
    if (!tier.games.some(g => g.profileKey === profileKey)) {
      await saveTier("basic", { games: [...tier.games, {
        ...tier.games[0], profileKey, enabled: true, newServerCreationEnabled: true, existingServerStartEnabled: true,
      }] });
    }
    const slots = game === "valheim" ? 10 : 6;
    const token = ["7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded", "valheim","unturned","dont-starve-together"].includes(game) ? "f".repeat(32) : undefined;
    if (token) expect(await createServer(userId,{profileKey,slots,name:"Missing"})).toHaveProperty("error");
    if (game === "valheim") expect(await createServer(userId,{profileKey,slots:8,name:"Undersized",token})).toHaveProperty("error");
    const created = await createServer(userId,{profileKey,slots,name:"Private",token});
    if ("error" in created) throw new Error(created.error);
    expect(created.server).not.toHaveProperty("sealedToken");
    const id = String(created.server._id);
    if (token) {
      const { replaceRentalToken } = await import("./servers");
      expect(await replaceRentalToken(userId,id,"")).toHaveProperty("error");
      expect(await replaceRentalToken(userId,id,"e".repeat(32))).toMatchObject({ok:true});
      expect(await CommunityServer.findById(id).lean()).not.toHaveProperty("sealedToken");
    }
    expect((await CommunityServer.findById(id).lean())?.privateRuntime).toBe(game);
    for (let run = 0; run < 2; run++) {
      const result = await startServer(userId,id);
      expect(result).not.toHaveProperty("error");
      expect(requestManagedHostRoom).toHaveBeenLastCalledWith(expect.objectContaining({
        communityServerId:id, customerOwned:true, identityProfile:game+"-unix-v1", settings:expect.objectContaining({maxPlayers:slots}),
      }));
      if (token) {
        expect(requestManagedHostRoom).toHaveBeenLastCalledWith(expect.objectContaining({sealedToken:expect.any(String)}));
        expect(JSON.stringify(vi.mocked(requestManagedHostRoom).mock.lastCall)).not.toContain(token);
      }
      expect(await used()).toBe(slots);
      await stopServer(userId,id);
      expect(await used()).toBe(0);
    }
  });
  it("keeps old worlds on their original runtime and rejects inconsistent handoffs", async () => {
    const id = await make("xonotic:base", 4);
    await CommunityServer.collection.updateOne({_id:new Types.ObjectId(id)}, {$unset:{privateRuntime:1}});
    expect(await startServer(userId,id)).not.toHaveProperty("error");
    expect(vi.mocked(requestManagedHostRoom).mock.calls.at(-1)?.[0]).not.toHaveProperty("identityProfile");
    await stopServer(userId,id);
    const before = vi.mocked(requestManagedHostRoom).mock.calls.length;
    await CommunityServer.collection.updateOne({_id:new Types.ObjectId(id)}, {$set:{privateRuntime:"factorio"}});
    expect(await startServer(userId,id)).toHaveProperty("error");
    expect(requestManagedHostRoom).toHaveBeenCalledTimes(before);
    expect(await used()).toBe(0);
  });

  it("rejects oversized saves and resizes before claiming slots", async () => {
    const profileKey = "no-more-room-in-hell:base";
    expect(await createServer(userId,{profileKey,slots:9,name:"Oversized"})).toHaveProperty("error");
    const id = await make(profileKey, 8);
    expect(await updateServer(userId,id,{slots:9})).toHaveProperty("error");
    expect(await updateServer(userId,id,{slots:1})).toHaveProperty("error");
    expect((await CommunityServer.findById(id).lean())?.allocatedSlots).toBe(8);
    expect(await used()).toBe(0);
  });
});
