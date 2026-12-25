import { it, expect, beforeAll, afterAll, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import CatalogGame from "../models/CatalogGame";
import Edition from "../models/Edition";
import DedicatedHostingTier from "../models/DedicatedHostingTier";
import CommunityServer from "../models/CommunityServer";
import DedicatedSubscription from "../models/DedicatedSubscription";
import CommunityServerProfile from "../models/CommunityServerProfile";
import CommunityHostingConfig from "../models/CommunityHostingConfig";
import PlatformEvent from "../models/PlatformEvent";
import CapacityReservation from "../models/CapacityReservation";
import { catalogSnapshot } from "../gameHost/catalogSnapshot";
import { eventProblem, syncEventBooking } from "../events/hosting";
import { GET, PUT } from "@/app/api/admin/hosting/catalog/route";
import { getTier, saveTier } from "./tier";
import { activePolicy } from "./arenaStore";
import { canStart } from "./arenaPolicy";
import { createServer, startServer, stopServer, offeredGames } from "./servers";
import { plannerData } from "./plannerData";
import { packageLineup } from "./packageLineup";
import { lineupCounts } from "./publicLineup";
import { countServerOptions } from "../catalogCounts";
import { included, type ArenaRow } from "./hostingTable";
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(), cacheTag: vi.fn(), revalidateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));
const auth = vi.hoisted(() => ({ viewer: false }));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminSession: async () =>
    auth.viewer
      ? { error: new Response(null, { status: 403 }) }
      : { session: { user: { id: "test" } } },
  requireAdminViewSession: async () => ({}),
}));
vi.mock("@/lib/gameHost/client", () => ({
  requestManagedHostRoom: vi.fn(async () => ({status:"running"})),
  listManagedHostRooms: vi.fn(async () => ({ok:true, rooms:[], jobs:{}})),
  stopManagedHostRoom: vi.fn(async () => ({ok:true})),
  fetchGameHostHealth: async () => ({
    configured: true,
    health: {
      lastSpawnTest: { openra: { ok: true, revision: "v1" } },
      gameStatus: {
        openra: { installed: true, ready: true, revision: "v1" },
        "battlefield-1943-reborn": { installed: true, ready: true },
      },
    },
  }),
}));
let db: MongoMemoryServer;
const owner = new Types.ObjectId();
const sub = new Types.ObjectId(),
  server = new Types.ObjectId();
beforeAll(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  await CatalogGame.collection.insertMany(
    ["openra", "battlefield-1943", "grand-theft-auto-v", "dayz", "swat-4-gold-edition", "mechwarrior-living-legends", "minecraft", "arma-3",
      "star-wars-dark-forces-remaster"].map((slug) => ({
      slug,
      title: slug,
      status: slug === "openra" ? "published" : "testing",
      published: slug === "openra",
      multiplayer: true,
      features: ["openra", "battlefield-1943", "grand-theft-auto-v", "minecraft"].includes(slug) ? ["Multiplayer", "Dedicated Servers"] : ["Multiplayer"],
    })),
  );
  await Edition.collection.insertMany(
    [
      ["grand-theft-auto-v", "fivem"],
      ["minecraft", "java"],
      ["minecraft", "bedrock"],
      ["arma-3", "cold-war-rearmed-iii"],
      ["star-wars-dark-forces-remaster", "co-op-edition"],
      ["battlefield-1943", "reborn"],
      ["openra", "ra2"],
      ["openra", "combined-arms"],
    ].map(([gameSlug, slug]) => ({
      gameSlug,
      slug,
      name: slug,
      status: "active",
      visibility: slug === "ra2" || slug === "fivem" ? "hidden" : "public",
    })),
  );
  await DedicatedHostingTier.create({
    key: "basic",
    games: [{ profileKey: "openra:base", supportedRegions: ["us-central"] }],
    regions: [{ key: "us-central", label: "Dallas", salesEnabled: true }],
    salesEnabled: true, startsDisabled: false,
    packages: [{ slots: 4, priceCents: 899, enabled: true, currency: "usd", stripePriceId: "price_test" }],
  });
  await DedicatedSubscription.collection.insertOne({
    _id: sub,
    userId: owner, slotCapacity: 4, allocatedSlots: 0,
    tier: "basic",
    status: "active",
    regionKey: "us-central",
  });
  await CommunityServer.collection.insertOne({
    _id: server,
    dedicatedSubscriptionId: sub,
    profileKey: "openra:base",
    ownerType: "user",
    runtimeState: "stopped",
  });
  await CommunityHostingConfig.create({
    key: "global",
    enabled: true,
    node: { enabled: true, regionKey: "us-central" },
    budget: { cpuCores: 16, ramBytes: 16000000000 },
  });
  await CommunityServerProfile.create({
    key: "openra:base",
    gameSlug: "openra",
    enabled: true,
    recipeSlug: "openra",
  });
}, 60000);
it("keeps pending servers visible for review without offering rentals or events", async () => {
  const { rows } = await catalogSnapshot();
  for (const key of ["dayz:base", "swat-4-gold-edition:base", "mechwarrior-living-legends:base",
    "minecraft:java", "minecraft:bedrock", "arma-3:cold-war-rearmed-iii", "grand-theft-auto-v:fivem",
    "star-wars-dark-forces-remaster:co-op-edition"]) {
    const row = rows.find(r => r.key === key);
    expect(row, key).toMatchObject({ ready: false, verified: false, rental: false, eligible: false, eventHosting: false });
    expect(row?.reason.length).toBeGreaterThan(30);
  }
  expect(rows.find(r => r.key === "grand-theft-auto-v:fivem")?.visible).toBe(false);
  expect(rows.some(r => r.key === "star-wars-dark-forces-remaster:base")).toBe(false);
  expect(rows.some(r => r.key === "grand-theft-auto-v:base" || r.key === "minecraft:base")).toBe(false);
});

afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
it("allows a viewer to read the preview while denying direct writes", async () => {
  auth.viewer = true;
  try {
    const response = await GET();
    expect(response.status).toBe(200);
    const { machines } = await response.json();
    expect(machines.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({key:"openra:base", arena:"Startup verified", mapped:true}),
      expect.objectContaining({key:"battlefield-1943:reborn", recipe:"battlefield-1943-reborn", mapped:true}),
    ]));
    expect(
      (await PUT(new Request("https://example.org", { method: "PUT" }))).status,
    ).toBe(403);
    expect(await activePolicy()).toBeNull();
  } finally {
    auth.viewer = false;
  }
});
it("uses exact editions and excludes testing games from enrollment", async () => {
  const s = await catalogSnapshot();
  expect(s.ready.has("openra:base")).toBe(true);
  expect(s.ready.has("openra:ra2")).toBe(false);
  expect(s.describe("battlefield-1943:reborn")).toMatchObject({
    ready: true,
    eligible: false,
  });
  expect(s.describe("battlefield-1943:base").ready).toBe(false);
});
it("audits without writes, rejects a stale activation and preserves existing servers across tier changes", async () => {
  const read = async () => await (await GET()).json();
  const old = await DedicatedHostingTier.findOne({ key: "basic" }).lean();
  const audit = await read();
  expect(audit.conflicts).toEqual([]);
  expect(await activePolicy()).toBeNull();
  const save = (token: string, changes: unknown[]) =>
    PUT(
      new Request("https://example.org", {
        method: "PUT",
        body: JSON.stringify({ token, changes, confirm: true }),
      }),
    );
  expect((await save(audit.token, [])).status).toBe(200);
  expect((await save(audit.token, [])).status).toBe(409);
  // Compare actual option identities, not just totals, with a rotation block in place.
  await CommunityServerProfile.updateOne({key:"openra:base"}, {$set:{verification:"blocked"}});
  try {
    const tier = await getTier("basic");
    const admin = (await read()).rows.filter((r:ArenaRow) => included(r, "basic")) as ArenaRow[];
    const keys = admin.map(r => r.key).sort();
    expect(keys).toContain("openra:base");
    expect(keys).not.toContain("openra:ra2");
    const packageGames = await packageLineup(tier, true);
    expect(lineupCounts(packageGames)).toEqual(countServerOptions(admin));
    expect(packageGames.flatMap(g=>g.options!.map(o=>g.gameSlug+":"+(o.slug||"base"))).sort()).toEqual(keys);
    expect((await offeredGames(tier,"us-central",4)).map(o=>o.profileKey).sort()).toEqual(keys);
    const planner = await plannerData();
    expect(Object.keys(planner.plans.find(p=>p.tier==="basic")?.sizes ?? {}).sort()).toEqual(keys);
  } finally {
    await CommunityServerProfile.updateOne({key:"openra:base"}, {$set:{verification:"verified"}});
  }
  const create = () => createServer(String(owner), {
    profileKey: "openra:base", slots: 4, name: "Catalog restart test",
  });
  const created = await create();
  expect(created).toMatchObject({status:201});
  if ("error" in created) throw Error(created.error);
  const id = String(created.server._id);
  const cycle = async () => {
    expect(await startServer(String(owner), id)).toMatchObject({ok:true});
    expect((await DedicatedSubscription.findById(sub).lean())?.allocatedSlots).toBe(4);
    expect(await stopServer(String(owner), id)).toMatchObject({ok:true});
    expect((await DedicatedSubscription.findById(sub).lean())?.allocatedSlots).toBe(0);
  };
  await cycle();
  const next = await read();
  expect(
    (
      await save(next.token, [
        { key: "openra:base", minimum: "basic", availability: "disabled" },
      ])
    ).status,
  ).toBe(409);
  expect(
    (
      await save(next.token, [
        { key: "openra:base", minimum: "pro", availability: "available" },
      ])
    ).status,
  ).toBe(200);
  expect(
    (await getTier("basic")).games.find((g) => g.profileKey === "openra:base")
      ?.newServerCreationEnabled,
  ).toBe(false);
  expect(
    (await getTier("extreme")).games.find((g) => g.profileKey === "openra:base")
      ?.newServerCreationEnabled,
  ).toBe(true);
  // A tier move protects the exact saved room, never a new purchase.
  expect(await create()).toMatchObject({error: "That game isn't available for new servers."});
  await cycle();
  const policy = (await activePolicy())!;
  expect(
    canStart(policy, {
      server: String(server),
      key: "openra:base",
      subscription: String(sub),
      tier: "basic",
    }),
  ).toBe(true);
  expect(await DedicatedHostingTier.findOne({ key: "basic" }).lean()).toEqual(
    old,
  );
  await saveTier("basic", { games: [] });
  expect(
    (await read()).rows.find((r: { key: string }) => r.key === "openra:base")
      .minimum,
  ).toBe("pro");
  const again = await read();
  const rollback = await PUT(
    new Request("https://example.org", {
      method: "PUT",
      body: JSON.stringify({
        token: again.token,
        changes: [],
        confirm: true,
        rollback: true,
      }),
    }),
  );
  expect(rollback.status).toBe(200);
  expect(
    (await read()).rows.find((r: { key: string }) => r.key === "openra:base")
      .minimum,
  ).toBe("basic");
});
it("validates hosted choices and reserves each scheduled party only once", async () => {
  const now = new Date("2030-01-01T12:00Z");
  expect(
    await eventProblem({
      gameSlug: "openra",
      startsAt: now,
      hostingMode: "hosted",
      maxParticipants: 100,
    }),
  ).toContain("players");
  expect(await PlatformEvent.countDocuments()).toBe(0);
  expect(await CapacityReservation.countDocuments()).toBe(0);
  expect(
    await eventProblem({
      gameSlug: "battlefield-1943",
      editionSlug: "reborn",
      startsAt: now,
      hostingMode: "hosted",
    }),
  ).toBeTruthy();
  expect(
    await eventProblem({
      gameSlug: "openra",
      startsAt: now,
      hostingMode: "hosted",
    }),
  ).toBeNull();
  for (let day=0;day<7;day++) {
    const startsAt = new Date(now.getTime()+day*86400000);
    const event = await PlatformEvent.create({
      title:"Hosted party",eventType:"party",gameSlug:"openra",hostingMode:"hosted",
      startsAt,endsAt:new Date(startsAt.getTime()+7200000),status:"published",
    });
    const booking={_id:event._id,startsAt,endsAt:event.endsAt,gameSlug:"openra",hostingMode:"hosted",status:"published"};
    await syncEventBooking(booking);
    await syncEventBooking(booking);
  }
  expect(await PlatformEvent.countDocuments({ hostingMode: "hosted" })).toBe(7);
  expect(await CapacityReservation.countDocuments({ state: "planned" })).toBe(
    7,
  );
  const first = await PlatformEvent.findOne({ hostingMode: "hosted" }).lean();
  await syncEventBooking({ ...first, status: "cancelled" });
  expect(await CapacityReservation.countDocuments({ state: "planned" })).toBe(
    6,
  );
  expect(await CapacityReservation.countDocuments({ state: "released" })).toBe(
    1,
  );
});
