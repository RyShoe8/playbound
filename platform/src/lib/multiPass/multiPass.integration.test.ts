import { S3Client } from "@aws-sdk/client-s3";
import { beforeAll, afterAll, afterEach, it, expect, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import type Stripe from "stripe";
import {
  manage,
  processMultiPassEvent,
  validPrice,
  reconcilePasses,
} from "./billing";
import {
  Activity,
  Passes,
  Purchases,
  Settings,
  benefits,
  config,
  largest,
  seatMap,
} from "./store";
import { exclusiveLibrary, mayPlay, partyOwned } from "./access";
import { plans } from "./plans";
import CatalogGame from "@/lib/models/CatalogGame";
import LibraryEntry from "@/lib/models/LibraryEntry";
import {
  canSeatAnother,
  partyCapacity,
  partySizeLimit,
  joinNeedsBoost,
} from "@/lib/entitlements/slots";
const api = vi.hoisted(() => ({
  subscriptions: { retrieve: vi.fn(), update: vi.fn() },
  subscriptionSchedules: { create: vi.fn(), update: vi.fn(), release: vi.fn() },
  checkout: {
    sessions: { create: vi.fn(), retrieve: vi.fn(), expire: vi.fn() },
  },
  prices: { retrieve: vi.fn(), list: vi.fn(), create: vi.fn() },
  webhookEndpoints: { list: vi.fn() },
  billingPortal: { configurations: { list: vi.fn() } },
  products: { retrieve: vi.fn(), create: vi.fn() },
}));
const hosted = vi.hoisted(() => vi.fn());
vi.mock("@/lib/selfHosted/billing", () => ({
  processSoftwareEvent: async () => false,
}));
vi.mock("@/lib/dedicatedHosting/billingEvents", () => ({
  processDedicatedStripeEvent: hosted,
}));
vi.mock("@/lib/communityHosting/reconcile", () => ({
  reconcileCommunityHosting: vi.fn(),
}));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => uid }));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminSession: async () => ({ session: { user: { id: uid } } }),
}));
vi.mock("@/lib/catalog", () => ({ getGame: vi.fn() }));
vi.mock("@/lib/editions", () => ({ listEditionsForGame: vi.fn() }));
vi.mock("@/lib/entitlements/pool", () => ({
  getPlatformLimits: vi.fn(),
  LIVE_STATUSES: [],
}));
vi.mock("stripe", async (importOriginal) => {
  const sdk = await importOriginal<typeof import("stripe")>();
  return {
    default: class extends sdk.default {
      constructor(key: string) {
        super(key);
        Object.assign(this, api);
      }
    },
  };
});
vi.mock("@/lib/db", () => ({ default: async () => {} }));
const uid = new mongoose.Types.ObjectId().toString();
const origin = "https://playbound.club";
const price = (seats: number) =>
  ({
    id: "price_" + seats,
    currency: "usd",
    unit_amount: plans.find((p) => p.seats === seats)?.cents,
    active: true,
    livemode: false,
    billing_scheme: "per_unit",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  }) as Stripe.Price;
let db: MongoMemoryServer;
beforeAll(async () => {
  db = await MongoMemoryServer.create({ binary: { version: "8.2.11" } });
  await mongoose.connect(db.getUri());
  await Passes.init();
}, 60000);
afterEach(async () => {
  await Promise.all(
    [Passes, Settings, Activity, Purchases].map((m) =>
      m.collection.deleteMany({}),
    ),
  );
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
afterAll(async () => {
  await mongoose.disconnect();
  await db.stop();
});
async function setup() {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_mock");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_mock");
  vi.stubEnv("MULTI_PASS_ENROLLMENT", "1");
  await Settings.create({
    _id: "site",
    enabled: true,
    prices: { "4": "price_4", "8": "price_8", "12": "price_12", "16": "price_16" },
  });
  api.prices.retrieve.mockImplementation(async (id) =>
    price(Number(id.slice(6))),
  );
  api.checkout.sessions.create.mockResolvedValue({
    id: "cs_test",
    url: "https://checkout.stripe.com/session",
  });
}
async function subscribe() {
  await setup();
  await manage(uid, "checkout", 8, origin);
  const { metadata } = api.checkout.sessions.create.mock.calls[0][0];
  const sub = {
    id: "sub_1",
    status: "active",
    customer: "cus_1",
    livemode: false,
    object: "subscription",
    metadata,
    latest_invoice: { status: "paid" },
    items: {
      data: [
        {
          price: price(8),
          quantity: 1,
          current_period_end: Math.floor(Date.now() / 1000) + 3600,
          id: "si_1",
        },
      ],
    },
  };
  api.subscriptions.retrieve.mockResolvedValue(sub);
  const event = {
    id: "evt_first",
    type: "customer.subscription.created",
    livemode: false,
    data: { object: sub },
  } as unknown as Stripe.Event;
  await processMultiPassEvent(event);
  return { sub, event };
}
it("accepts only the exact monthly USD prices and starts with sales closed", async () => {
  expect((await config()).enabled).toBe(false);
  for (const tier of plans) {
    expect(validPrice(price(tier.seats), tier.seats)).toBe(true);
    expect(
      validPrice({ ...price(tier.seats), currency: "eur" }, tier.seats),
    ).toBe(false);
    expect(
      validPrice({ ...price(tier.seats), unit_amount: 1 }, tier.seats),
    ).toBe(false);
  }
});
it("checks out 16 guaranteed slots and covers the host even at zero community availability", async () => {
  await setup();
  const { POST } = await import("@/app/api/multi-pass/[action]/route");
  const response = await POST(request("/api/multi-pass/checkout", { seats: 16 }), { params: Promise.resolve({action:"checkout"}) });
  expect(response.status).toBe(200);
  expect(api.checkout.sessions.create.mock.calls[0][0].line_items).toEqual([{ price:"price_16", quantity:1 }]);
  for (const {seats} of plans) {
    const ctx = {multiPassSeats: seats, freeHardCap: 8, planSlots: 0, absoluteCap: 64, memberCount: 0, poolAvailable: 0};
    expect(partyCapacity(ctx)).toBe(seats);
    expect(canSeatAnother(ctx).ok).toBe(true);
    expect(canSeatAnother({...ctx, memberCount: seats}).ok).toBe(false);
    expect(partyCapacity({...ctx, poolAvailable: 8})).toBe(seats + 8);
  }
});
it("serializes checkout, does not grant on redirect and rejects an unrelated product", async () => {
  await setup();
  const results = await Promise.allSettled([
    manage(uid, "checkout", 4, origin),
    manage(uid, "checkout", 4, origin),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(api.checkout.sessions.create).toHaveBeenCalledTimes(1);
  expect(benefits(await Passes.findById(uid)).active).toBe(false);
  expect(
    await processMultiPassEvent({
      data: { object: { metadata: { product: "arena" } } },
    } as unknown as Stripe.Event),
  ).toBe(false);
});
it("grants paid seats once, ignores replays, reconciles and revokes on cancellation", async () => {
  const { sub, event } = await subscribe();
  expect(benefits(await Passes.findById(uid))).toMatchObject({
    adFree: true,
    exclusiveGamesIncluded: true,
    additionalPartySlots: 8,
  });
  await processMultiPassEvent(event);
  expect(api.subscriptions.retrieve).toHaveBeenCalledTimes(1);
  await expect(manage(uid, "checkout", 12, origin)).rejects.toThrow();
  sub.status = "past_due";
  await reconcilePasses();
  const row = await Passes.findById(uid).orFail();
  expect(benefits(row).active).toBe(true);
  expect(benefits(row, new Date(Date.now() + 5 * 86400000)).active).toBe(false);
  sub.status = "canceled";
  await processMultiPassEvent({ ...event, id: "evt_end" });
  expect(benefits(await Passes.findById(uid))).toMatchObject({
    active: false,
    subscribed: false,
  });
  sub.status = "active";
  await processMultiPassEvent({ ...event, id: "evt_late" });
  expect(benefits(await Passes.findById(uid)).active).toBe(false);
});
it("uses immediate paid upgrades and defers lower prices to renewal", async () => {
  await subscribe();
  await manage(uid, "change", 12, origin);
  expect(api.subscriptions.update).toHaveBeenCalledWith(
    "sub_1",
    expect.objectContaining({
      payment_behavior: "pending_if_incomplete",
      proration_behavior: "always_invoice",
    }),
  );
  api.subscriptionSchedules.create.mockResolvedValue({
    id: "sch_1",
    phases: [{ start_date: 1 }],
  });
  await manage(uid, "change", 4, origin);
  expect(
    api.subscriptionSchedules.update.mock.calls[0][1].phases[1].items[0].price,
  ).toBe("price_4");
  await manage(uid, "cancel", 0, origin);
  expect(api.subscriptions.update).toHaveBeenCalledWith("sub_1", {
    cancel_at_period_end: true,
  });
});
it("uses only the largest seat bonus within the game ceiling and leaves existing members alone", async () => {
  const second = new mongoose.Types.ObjectId().toString();
  for (const [id, n] of [
    [uid, 4],
    [second, 12],
  ] as const)
    await Passes.create({
      _id: id,
      grantSeats: n,
      grantUntil: new Date(Date.now() + 60000),
    });
  expect(largest([uid, second], await seatMap([uid, second]))).toBe(12);
  const party = {
    multiPassSeats: 12,
    freeHardCap: 8,
    absoluteCap: 16,
    planSlots: 0,
    poolAvailable: 20,
    memberCount: 8,
    boostSeats: 4,
    boostState: "available" as const,
  };
  expect(partyCapacity(party)).toBe(16);
  expect(partySizeLimit(8, party)).toBe(16);
  expect(partySizeLimit(4, party)).toBe(4);
  expect(joinNeedsBoost(party)).toBe(false);
  expect(canSeatAnother({ ...party, poolAvailable: 0 }).ok).toBe(true);
  expect(
    canSeatAnother({ ...party, multiPassSeats: 0, memberCount: 16 }).ok,
  ).toBe(false);
});
it("does not confuse a bookmark or installed file with permanent exclusive access", async () => {
  const slug = "test-exclusive";
  await CatalogGame.collection.insertOne({
    slug,
    title: "Test",
    multiPassExclusive: true,
    status: "published",
  });
  await LibraryEntry.collection.insertOne({
    userId: new mongoose.Types.ObjectId(uid),
    gameSlug: slug,
    saved: true,
  });
  expect(await partyOwned(uid)).not.toContain(slug);
  expect(await mayPlay(uid, slug)).toBe(false);
  expect((await exclusiveLibrary(uid, true))[0].included).toBe(true);
  await Purchases.create({ userId: uid, slug, reference: "order" });
  expect(await mayPlay(uid, slug)).toBe(true);
  expect((await exclusiveLibrary(uid, false))[0].owned).toBe(true);
});
it("matches imported store IDs and keeps alternate installs separate from paid originals", async () => {
  const { default: Stores } = await import("@/lib/models/OwnedStoreLibrary");
  const userId = new mongoose.Types.ObjectId();
  await Stores.collection.insertOne({
    userId,
    source: "desktop",
    games: [
      { store: "Steam", id: "102" },
      { store: "GOG Galaxy", id: "142" },
      { store: "Epic Games", id: "ABC" },
    ],
  });
  await CatalogGame.collection.insertMany([
    { slug: "s", steamAppId: "102" },
    { slug: "g", externalIds: { gog: "142" } },
    { slug: "e", externalIds: { epic: "ABC" } },
  ]);
  await LibraryEntry.collection.insertMany([
    { userId, gameSlug: "paid", installed: true, editionSlug: "free-variant" },
    { userId, gameSlug: "installed", installed: true },
  ]);
  expect((await partyOwned(String(userId))).sort()).toEqual([
    "e",
    "g",
    "installed",
    "s",
  ]);
});

it("anchors grace to the last paid period even when an open renewal advances the Stripe period", async () => {
  const { sub } = await subscribe();
  const paidThrough = (await Passes.findById(uid).orFail()).periodEnd!;
  sub.latest_invoice.status = "open";
  sub.items.data[0].current_period_end += 30 * 86400;
  await reconcilePasses();
  sub.status = "past_due";
  await reconcilePasses();
  const row = await Passes.findById(uid).orFail();
  expect(row.graceUntil?.getTime()).toBe(paidThrough.getTime() + 3 * 86400000);
});
it("preserves existing access without granting a pending upgrade", async () => {
  const { sub } = await subscribe();
  sub.latest_invoice.status = "open";
  Object.assign(sub, { pending_update: { expires_at: 123 } });
  await reconcilePasses();
  expect(benefits(await Passes.findById(uid)).additionalPartySlots).toBe(8);
});

const request = (path: string, body: unknown) =>
  new Request(origin + path, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
it("prepares only missing prices in the existing Stripe account without opening enrollment", async () => {
  const { POST } = await import("@/app/api/admin/multi-pass/route");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_mock");
  vi.stubEnv("VERCEL_ENV", "preview");
  const run = (mode: string) =>
    POST(request("/api/admin/multi-pass", { action: "prepare", mode }));
  expect((await run("live")).status).toBe(400);
  const product = "playbound_multi_pass";
  api.prices.list.mockResolvedValue({
    data: [{ ...price(4), product, lookup_key: product + "_usd_month_4_v1" }],
  });
  api.products.retrieve.mockResolvedValue({
    active: true,
    metadata: { product },
  });
  api.prices.create.mockImplementation(async (data) =>
    price(Number(data.metadata.seats)),
  );
  api.prices.retrieve.mockImplementation(async (id) =>
    price(Number(id.slice(6))),
  );
  expect((await run("test")).status).toBe(200);
  expect((await run("test")).status).toBe(200);
  expect(api.prices.create).toHaveBeenCalledTimes(3);
  expect(api.prices.create.mock.calls.map(([p]) => p.unit_amount)).toEqual([
    900, 1200, 1500,
  ]);
  expect((await config()).plans.map((p) => p.price)).toEqual([
    "price_4",
    "price_8",
    "price_12",
    "price_16",
  ]);
  expect((await Settings.findById("site"))?.enabled).toBe(false);
  expect(api.checkout.sessions.create).not.toHaveBeenCalled();
});
it("moves new 12-slot purchases to $12 and retains old renewals without changing the subscription", async () => {
  const { sub } = await subscribe();
  const { POST } = await import("@/app/api/admin/multi-pass/route");
  vi.stubEnv("VERCEL_ENV","preview");
  const old = { ...price(12), id:"price_old", unit_amount:1300 };
  expect(validPrice(old,12)).toBe(false);
  await Settings.updateOne({_id:"site"}, {$set:{enabled:false,prices:{"4":"price_4","8":"price_8","12":old.id}}});
  api.prices.retrieve.mockImplementation(async id => id === old.id ? old : price(Number(id.slice(6))));
  api.prices.list.mockResolvedValue({data:[]});
  api.products.retrieve.mockResolvedValue({active:true,metadata:{product:"playbound_multi_pass"}});
  api.prices.create.mockImplementation(async d => price(Number(d.metadata.seats)));
  const response = await POST(request("/api/admin/multi-pass",{action:"prepare",mode:"test"}));
  expect(response.status).toBe(200);
  expect((await config()).retired?.get(old.id)).toBe(12);
  expect(api.prices.create.mock.calls.map(([p]) => p.unit_amount)).toEqual([1200,1500]);
  sub.items.data[0].price = old;
  await reconcilePasses();
  expect(benefits(await Passes.findById(uid)).additionalPartySlots).toBe(12);
  expect(api.subscriptions.update).not.toHaveBeenCalled();
});
it("returns only active owner badges and never combines Forge with Orbit", async () => {
  const { subscriberBadges } = await import("./subscriberBadges");
  const { Accounts, issue, reserveCloud } = await import("../selfHosted/registry");
  const { default: Dedicated } = await import("../models/DedicatedSubscription");
  const ids = Array.from({length: 6}, () => new mongoose.Types.ObjectId());
  const people = ids.map((_id,i) => ({_id, usernameNormalized:"u"+i}));
  const now = new Date();
  await Passes.create({_id:String(ids[0]), grantSeats:16,grantUntil:new Date(+now+60000)});
  await Dedicated.collection.insertOne({userId:ids[0],status:"active",admins:[{userId:ids[1]}]});
  await Accounts.create([
    {owner:String(ids[0]), active:true, limit:3, licenseProduct:"forge"},
    {owner:String(ids[1]), active:true, limit:3, licenseProduct:"orbit"},
    {owner:String(ids[2]), active:false, limit:1, licenseProduct:"orbit"},
    {owner:String(ids[3]), active:true, limit:1, licenseProduct:"forge",billingKey:"expired",paidUntil:new Date(0)},
    {owner:String(ids[4]), active:true, limit:1},
    {owner:String(ids[5]), active:true, limit:1, machines:[{id:"old",name:"old",credential:"test", cloud:"ubuntu"}]},
  ]);
  expect(await subscriberBadges(people)).toEqual([
    {name:"u0",products:["multiPass","arena","forge"]},
    {name:"u1",products:["orbit"]},
    {name:"u5",products:["orbit"]},
  ]);
  await expect(issue(String(ids[1]))).rejects.toThrow();
  await expect(reserveCloud(String(ids[0]),"wrong","ubuntu")).rejects.toThrow();
  await expect(issue(String(ids[0]))).resolves.toBeTruthy();
});
it("routes signed events through the shared webhook and enforces membership on private downloads", async () => {
  const visibility = await import("./visibility");
  const { POST: checkout, GET } = await import(
    "@/app/api/multi-pass/[action]/route"
  );
  const { POST: webhook } = await import(
    "@/app/api/hosting/stripe-webhook/route"
  );
  const { GET: account } = await import("@/app/api/me/entitlements/route");
  const { default: SDK } =
    await vi.importActual<typeof import("stripe")>("stripe");
  const sdk = new SDK("sk_test_mock");
  const path = "/api/hosting/stripe-webhook";
  function deliver(event: object, secret = "whsec_mock") {
    const payload = JSON.stringify(event);
    return webhook(
      new Request(origin + path, {
        method: "POST",
        body: payload,
        headers: {
          "stripe-signature": sdk.webhooks.generateTestHeaderString({
            payload,
            secret,
          }),
        },
      }),
    );
  }
  const slug = "private-test";
  await CatalogGame.collection.insertOne({
    slug,
    status: "published",
    title: "Private",
    multiPassExclusive: true,
  });
  const download = () =>
    GET(new Request(origin + "/api/multi-pass/download?game=" + slug), {
      params: Promise.resolve({ action: "download" }),
    });
  await setup();
  vi.stubEnv("MULTI_PASS_BUCKET", "test-private");
  vi.stubEnv("AWS_PROFILE", undefined);
  vi.stubEnv("AWS_ACCESS_KEY_ID", "test");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test");
  expect(
    (
      await checkout(request("/api/multi-pass/checkout", { seats: 4 }), {
        params: Promise.resolve({ action: "checkout" }),
      })
    ).status,
  ).toBe(200);
  expect((await download()).status).toBe(403);
  const { metadata } = api.checkout.sessions.create.mock.calls[0][0];
  const sub = {
    object: "subscription",
    id: "sub_test",
    status: "active",
    customer: "cus_test",
    metadata,
    livemode: false,
    latest_invoice: { status: "paid" },
    items: {
      data: [
        {
          quantity: 1,
          price: price(4),
          current_period_end: Math.floor(Date.now() / 1000) + 3600,
        },
      ],
    },
  };
  api.subscriptions.retrieve.mockResolvedValue(sub);
  const event = {
    id: "evt_multi",
    type: "customer.subscription.created",
    livemode: false,
    data: { object: sub },
  };
  expect((await deliver(event, "whsec_other")).status).toBe(400);
  expect((await download()).status).toBe(403);
  expect((await deliver(event)).status).toBe(200);
  expect((await deliver(event)).status).toBe(200);
  expect(hosted).not.toHaveBeenCalled();
  const rights = await account(new Request(origin + "/api/me/entitlements"));
  expect(await rights.json()).toMatchObject({
    showAds: false,
    multiPassPublic: true,
    multiPass: { additionalPartySlots: 4 },
  });
  vi.spyOn(visibility, "multiPassPublic", "get").mockReturnValue(false);
  const privateRights = await account(new Request(origin + "/api/me/entitlements"));
  const payload = await privateRights.json();
  expect(payload).not.toHaveProperty("multiPass");
  expect(payload.showAds).toBe(false);
  const probe = vi
    .spyOn(
      S3Client.prototype as unknown as {
        send: () => Promise<{ ContentLength: number }>;
      },
      "send",
    )
    .mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } })
    .mockResolvedValue({ ContentLength: 512 });
  expect((await download()).status).toBe(503);
  const response = await download();
  expect(probe).toHaveBeenCalledTimes(2);
  const url = new URL((await response.json()).url);
  expect(url.pathname).toBe("/exclusive/private-test/base/win32.zip");
  expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
  expect(response.headers.get("cache-control")).toContain("no-store");
  sub.status = "canceled";
  expect(
    (
      await deliver({
        ...event,
        id: "evt_deleted",
        type: "customer.subscription.deleted",
      })
    ).status,
  ).toBe(200);
  expect((await download()).status).toBe(403);
  expect(
    (
      await deliver({
        ...event,
        id: "evt_host",
        data: { object: { ...sub, metadata: { playbound_hold_id: "other" } } },
      })
    ).status,
  ).toBe(200);
  expect(hosted).toHaveBeenCalledOnce();
});
it("checks deployed configuration with no mutations and reports a partial hosting webhook", async () => {
  const { GET } = await import("@/app/api/admin/multi-pass/route");
  await setup();
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("STRIPE_MULTI_PASS_PORTAL_CONFIG", undefined);
  api.billingPortal.configurations.list.mockResolvedValue({
    data: [
      {
        active: true,
        features: {
          invoice_history: { enabled: true },
          payment_method_update: { enabled: true },
        },
      },
    ],
  });
  const hook = {
    status: "enabled",
    url: origin + "/api/hosting/stripe-webhook",
    enabled_events: ["checkout.session.completed"],
  };
  api.webhookEndpoints.list.mockResolvedValue({ data: [hook] });
  const check = async () => {
    const res = await GET(
      new Request(origin + "/api/admin/multi-pass?checks=1"),
    );
    expect(res.headers.get("cache-control")).toContain("no-store");
    const report = (await res.json()) as { name: string; ok: boolean }[];
    expect(JSON.stringify(report)).not.toContain("whsec_mock");
    expect(report.filter((c) => c.name.startsWith("+") && c.ok)).toHaveLength(
      plans.length,
    );
    return report.find((c) => c.name.includes("webhook"))?.ok;
  };
  expect(await check()).toBe(false);
  hook.enabled_events = ["*"];
  expect(await check()).toBe(true);
  expect(api.prices.create).not.toHaveBeenCalled();
  expect(api.checkout.sessions.create).not.toHaveBeenCalled();
});
it("allows a subscriber to keep a paid plan after new enrollments close", async () => {
  const { sub } = await subscribe();
  const schedule = {
    id: "sched",
    phases: [
      {
        start_date: sub.items.data[0].current_period_end,
        items: [{ price: "price_4" }],
      },
    ],
  };
  Object.assign(sub, { schedule });
  await reconcilePasses();
  expect(benefits(await Passes.findById(uid)).nextSeats).toBe(4);
  vi.stubEnv("MULTI_PASS_ENROLLMENT", "0");
  await expect(manage(uid, "change", 12, origin)).rejects.toThrow();
  api.subscriptionSchedules.release.mockImplementation(async () =>
    Object.assign(sub, { schedule: null }),
  );
  await manage(uid, "change", 8, origin);
  expect(api.subscriptionSchedules.release).toHaveBeenCalledWith("sched");
  expect(api.subscriptions.update).not.toHaveBeenCalled();
  expect(benefits(await Passes.findById(uid)).nextSeats).toBeNull();
});

it("keeps membership endpoints closed when visibility is off even if enrollment is ready", async () => {
  const visibility = await import("./visibility");
  vi.spyOn(visibility, "multiPassPublic", "get").mockReturnValue(false);
  vi.stubEnv("MULTI_PASS_ENROLLMENT", "1");
  const { GET, POST } = await import("@/app/api/multi-pass/[action]/route");
  for (const action of ["plans", "me", "badges", "checkout", "reactivate", "change", "portal"]) {
    const handler = ["plans", "me"].includes(action) ? GET : POST;
    const response = await handler(new Request(origin + "/api/multi-pass/" + action, {
      method: handler === GET ? "GET" : "POST",
      headers: { origin },
    }), { params: Promise.resolve({ action }) });
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toContain("no-store");
  }
});
