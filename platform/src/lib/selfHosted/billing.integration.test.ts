import { beforeAll, afterAll, afterEach, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import {
  Accounts,
  initialize,
  plans,
  grant,
  issue,
  enroll,
  poll,
  enqueue,
  readJob,
  complete,
  disconnect,
  partyServer,
  LicensePaused,
} from "./registry";
import {
  machineAccess,
  softwarePortal,
  refreshSoftware,
  softwareCheckout,
  softwareCheckoutEnabled,
  processSoftwareEvent,
  billingSummary,
  changeRenewal,
  abandonCheckout,
} from "./billing";

import { syncSoftwarePrices, softwareCatalog } from "./stripePrices";

const api = vi.hoisted(() => ({
  billingPortal: {
    sessions: { create: vi.fn() },
    configurations: { create: vi.fn(), retrieve: vi.fn(), update: vi.fn() },
  },
  products: { retrieve: vi.fn(), create: vi.fn() },
  invoicePayments: { list: vi.fn() },
  prices: { retrieve: vi.fn(), list: vi.fn(), create: vi.fn() },
  checkout: {
    sessions: { create: vi.fn(), retrieve: vi.fn(), expire: vi.fn() },
  },
  subscriptions: { retrieve: vi.fn(), update: vi.fn() },
}));
vi.mock("stripe", () => ({
  default: class {
    billingPortal = api.billingPortal;
    invoicePayments = api.invoicePayments;
    prices = api.prices;
    products = api.products;
    checkout = api.checkout;
    subscriptions = api.subscriptions;
  },
}));
vi.mock("@/lib/db", () => ({ default: async () => {} }));
let db: MongoMemoryServer;
beforeAll(async () => {
  db = await MongoMemoryServer.create({ binary: { version: "8.2.11" } });
  await mongoose.connect(db.getUri());
  await initialize();
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  await db.stop();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
function setup(machines = 1, period: "month" | "year" = "year", amount = 3500) {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("SELF_HOSTED_PRIVATE_TEST", "1");
  vi.stubEnv("SELF_HOSTED_FORGE", "1");
  vi.stubEnv("SELF_HOSTED_LIGHTSAIL", "0");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_mock");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_mock");
  vi.stubEnv("SELF_HOSTED_BILLING", "sandbox");
  for (const p of plans)
    for (const period of ["month", "year"])
      vi.stubEnv(
        "STRIPE_SOFTWARE_" +
          p.machines +
          "_" +
          period.toUpperCase() +
          "_PRICE_ID",
        "price_" + p.machines + period,
      );
  const owner = randomUUID(),
    origin = "https://example.test";
  const session = {
    id: "cs_" + owner,
    metadata: {},
    status: "open",
    livemode: false,
    url: "https://checkout.stripe.com/c/pay/foo",
  };
  const price = {
    id: "price_" + machines + period,
    unit_amount: amount,
    currency: "usd",
    livemode: false,
    active: true,
    recurring: {
      interval: period as string,
      interval_count: 1,
      usage_type: "licensed",
    },
  };
  const sub = {
    id: "sub_" + owner,
    customer: "cus_" + owner,
    metadata: {},
    status: "active",
    livemode: false,
    cancel_at_period_end: false,
    latest_invoice: { id: "in_1", status: "paid", amount_paid: amount },
    items: {
      data: [
        {
          id: "si_test",
          price,
          quantity: 1,
          current_period_end: Math.floor(Date.now() / 1000) + 3600,
        },
      ],
    },
  };
  api.prices.retrieve.mockResolvedValue(price);
  api.checkout.sessions.create.mockImplementation(async (body) => {
    session.metadata = body.metadata;
    sub.metadata = body.subscription_data.metadata;
    return session;
  });
  api.checkout.sessions.retrieve.mockResolvedValue(session);
  api.checkout.sessions.expire.mockResolvedValue({
    ...session,
    status: "expired",
  });
  api.subscriptions.retrieve.mockImplementation(async () =>
    structuredClone(sub),
  );
  api.subscriptions.update.mockImplementation(async (_, input) =>
    Object.assign(sub, input),
  );
  const checkout = () => softwareCheckout(owner, machines, period, origin);
  const send = (type = "customer.subscription.updated", obj: unknown = sub) =>
    processSoftwareEvent({
      type,
      data: { object: obj },
      livemode: false,
    } as Stripe.Event);
  return { owner, sub, checkout, send, session, price };
}
it.each([
  [1, "month", 499],
  [1, "year", 3500],
  [3, "month", 999],
  [3, "year", 7000],
  [10, "month", 2499],
  [10, "year", 17500],
] as const)(
  "Forge activates %i machines per %s for %i cents",
  async (machines, period, amount) => {
    const { owner, checkout, send, sub, session, price } = setup(
      machines,
      period,
      amount,
    );
    await checkout();
    expect(api.checkout.sessions.create.mock.calls[0][0].line_items).toEqual([
      { price: price.id, quantity: 1 },
    ]);
    await expect(issue(owner)).rejects.toThrow();
    await send("checkout.session.completed", {
      ...session,
      subscription: sub.id,
    });
    expect(await billingSummary(owner)).toMatchObject({
      state: "active",
      machines,
    });
    for (let i = 0; i < machines; i++) {
      await enroll(
        await issue(owner),
        (i + 1).toString(16).repeat(64),
        "Forge " + i,
      );
    }
    await expect(issue(owner)).rejects.toThrow();
  },
);

it("takes a Forge subscription through pairing, a party, stop and revocation", async () => {
  const { owner, checkout, send, session, sub } = setup();
  await checkout();
  await send("checkout.session.completed", {
    ...session,
    subscription: sub.id,
  });
  const agent = "c".repeat(64);
  const id = await enroll(await issue(owner), agent, "Test PC");
  const check = () =>
    poll(
      id,
      agent,
      new Date(),
      {
        games: ["openarena"],
        rooms: 1,
        system: "windows",
        basePort: 27969,
        free: 1024,
      },
      "203.0.113.8",
    );
  await check();
  const run = async (action: "start" | "stop") => {
    const { key } = await enqueue(owner, id, {
      game: "openarena",
      room: 1,
      action,
    });
    const job = await check();
    expect(job?.key).toBe(key);
    await complete(id, key, job!.lease!, true, new Date(), {
      online: action === "start",
      port: 27969,
      map: action === "start" ? "oa_dm1" : null,
      players: 0,
      bots: 0,
      free: 1024,
      limit: 8,
    });
    expect((await readJob(owner, id, key)).state).toBe("done");
    return key;
  };
  const started = await run("start");
  expect(await partyServer(owner, "openarena", started)).toMatchObject({
    server: { host: "203.0.113.8", port: 27969 },
    limit: 8,
  });
  expect(await partyServer(randomUUID(), "openarena", started)).toBeNull();
  await run("stop");
  expect(await partyServer(owner, "openarena", started)).toBeNull();
  await disconnect(owner, id);
  await expect(check()).rejects.toThrow();
  await expect(issue(owner)).resolves.toMatch(/^[0-9a-f]{64}$/);
});

it("keeps private access scoped to granted accounts and separate from checkout", async () => {
  const { owner } = setup();
  vi.stubEnv("SELF_HOSTED_SALES", "0");
  expect(await machineAccess(owner)).toEqual({
    machinePilot: false,
    softwareBilling: false,
  });
  await grant(owner, 1, "test-admin");
  expect(await machineAccess(owner)).toEqual({
    machinePilot: true,
    softwareBilling: false,
  });
  expect(await machineAccess(randomUUID())).toEqual({
    machinePilot: false,
    softwareBilling: false,
  });
});

it("syncs a separate Forge catalog, retries incomplete syncs and keeps sales closed", async () => {
  const { owner, checkout } = setup();
  for (const p of plans)
    for (const period of ["MONTH", "YEAR"])
      vi.stubEnv(
        "STRIPE_SOFTWARE_" + p.machines + "_" + period + "_PRICE_ID",
        "",
      );
  await expect(syncSoftwarePrices()).rejects.toThrow();
  expect(api.products.retrieve).not.toHaveBeenCalled();
  vi.stubEnv("SELF_HOSTED_SALES", "0");
  const products = new Map();
  const prices = new Map();
  api.products.retrieve.mockImplementation(async (id) => {
    if (!products.has(id)) throw { code: "resource_missing", statusCode: 404 };
    return products.get(id);
  });
  api.products.create.mockImplementation(async (data) => {
    const product = { ...data, active: true, livemode: false };
    products.set(data.id, product);
    return product;
  });
  api.prices.list.mockImplementation(async ({ lookup_keys: [key] }) => ({
    data: prices.has(key) ? [prices.get(key)] : [],
  }));
  api.prices.create.mockImplementation(async (data) => {
    const price = {
      ...data,
      id: "price_auto" + prices.size,
      active: true,
      livemode: false,
      recurring: {
        ...data.recurring,
        interval_count: 1,
        usage_type: "licensed",
      },
    };
    prices.set(data.lookup_key, price);
    return price;
  });
  const portal = {
    id: "bpc_test",
    is_default: false,
    active: true,
    livemode: false,
    metadata: { playbound_product: "playbound_machine_license" },
  };
  const config = api.billingPortal.configurations;
  const first = {
    ...portal,
    id: "bpc_first",
    is_default: true,
    business_profile: { headline: "Manage your PlayBound machine license" },
  };
  config.create
    .mockRejectedValueOnce(Error("network"))
    .mockResolvedValueOnce(first)
    .mockResolvedValue(portal);
  config.retrieve.mockResolvedValueOnce(first).mockResolvedValue(portal);
  config.update
    .mockResolvedValueOnce({
      ...first,
      features: { subscription_update: { enabled: false } },
    })
    .mockResolvedValue(portal);
  try {
    await expect(syncSoftwarePrices()).rejects.toThrow("network");
    expect(await softwareCatalog()).toBeNull();
    expect(await syncSoftwarePrices()).toEqual({ created: 0, synced: 6 });
    expect(await syncSoftwarePrices()).toEqual({ created: 0, synced: 6 });
    expect(api.products.create).toHaveBeenCalledTimes(3);
    expect(api.prices.create).toHaveBeenCalledTimes(6);
    expect(await softwareCheckoutEnabled()).toBe(false);
    await expect(checkout()).rejects.toThrow();
    config.retrieve.mockResolvedValueOnce({ ...portal, is_default: true });
    await expect(syncSoftwarePrices()).rejects.toThrow("ownership");
    expect(config.update).toHaveBeenCalledTimes(2);
    expect(config.update).toHaveBeenNthCalledWith(
      1,
      first.id,
      expect.objectContaining({
        features: expect.objectContaining({
          subscription_update: { enabled: false, products: "" },
        }),
      }),
    );
    expect(config.create.mock.calls[2][1].idempotencyKey).not.toBe(
      config.create.mock.calls[1][1].idempotencyKey,
    );
    expect(await softwareCatalog()).toMatchObject({ portal: "bpc_test" });
    vi.stubEnv("SELF_HOSTED_SALES", "1");
    api.prices.retrieve.mockResolvedValue(
      prices.get("playbound_machine_license_1_year_3500"),
    );
    await checkout();
    expect(api.checkout.sessions.create.mock.calls[0][0].line_items).toEqual([
      { price: "price_auto1", quantity: 1 },
    ]);
    await expect(issue(owner)).rejects.toThrow();
  } finally {
    await mongoose.connection
      .collection("softwareStripeCatalogs")
      .deleteOne({ portal: "bpc_test" });
  }
});
it("keeps test checkout closed with live keys, a missing price, or production", async () => {
  setup();
  expect(await softwareCheckoutEnabled()).toBe(true);
  vi.stubEnv("VERCEL_ENV", "production");
  expect(await softwareCheckoutEnabled()).toBe(false);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_disabled");
  expect(await softwareCheckoutEnabled()).toBe(false);
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_mock");
  vi.stubEnv("STRIPE_SOFTWARE_3_MONTH_PRICE_ID", "");
  expect(await softwareCheckoutEnabled()).toBe(false);
});
it("reuses one checkout and grants only after a paid server-side verification", async () => {
  const { owner, sub, checkout, send, session } = setup();
  expect(await checkout()).toEqual(await checkout());
  expect(api.checkout.sessions.create).toHaveBeenCalledTimes(1);
  await expect(issue(owner)).rejects.toThrow();
  await send("checkout.session.completed", {
    ...session,
    subscription: sub.id,
  });
  await Promise.all([send(), send()]);
  expect((await billingSummary(owner)).state).toBe("active");
  const key = "a".repeat(64);
  const id = await enroll(await issue(owner), key, "Pilot");
  await expect(issue(owner)).rejects.toThrow();
  await expect(grant(owner, 10, "admin")).rejects.toThrow();
  await expect(checkout()).rejects.toThrow();
  expect((await changeRenewal(owner, true)).renewalOff).toBe(true);
  expect(await poll(id, key)).toBeNull();
  const pending = await enqueue(owner, id, { action: "restart" });
  sub.status = "past_due";
  sub.latest_invoice.status = "open";
  await send("invoice.payment_failed", {
    parent: {
      subscription_details: { metadata: sub.metadata, subscription: sub.id },
    },
  });
  await expect(poll(id, key)).rejects.toThrow(LicensePaused);
  sub.status = "active";
  sub.latest_invoice.status = "paid";
  await send();
  expect(await poll(id, key)).toBeNull();
  expect((await readJob(owner, id, pending.key)).state).toBe("failed");
  expect(await machineAccess(owner)).toEqual({
    machinePilot: true,
    softwareBilling: true,
  });
  await Accounts.updateOne({ owner }, { $set: { paidUntil: new Date(0) } });
  expect(await machineAccess(owner)).toEqual({
    machinePilot: false,
    softwareBilling: true,
  });
  await expect(poll(id, key)).rejects.toThrow();
  sub.status = "canceled";
  await send("customer.subscription.deleted");
  sub.status = "active";
  await send();
  expect((await billingSummary(owner)).state).toBe("canceled");
  expect((await Accounts.findOne({ owner }))?.machines.length).toBe(1);
});
it("checks prices and protects unrelated events and manual grants", async () => {
  const { owner, checkout, send, price } = setup();
  price.unit_amount = 1;
  await expect(checkout()).rejects.toThrow();
  price.unit_amount = 3500;
  await grant(owner, 3, "admin");
  await expect(checkout()).rejects.toThrow();
  expect(await send("invoice.paid", {})).toBe(false);
  expect(api.checkout.sessions.create).not.toHaveBeenCalled();
  expect((await billingSummary(owner)).machines).toBe(3);
});
it("requires confirmed expiration before replacing a checkout", async () => {
  const { owner, checkout, session } = setup();
  await checkout();
  session.status = "complete";
  await expect(abandonCheckout(owner)).rejects.toThrow();
  session.status = "open";
  await abandonCheckout(owner);
  expect(api.checkout.sessions.expire).toHaveBeenCalledOnce();
  expect((await billingSummary(owner)).state).toBe("canceled");
});
it("does not activate an unpaid invoice or a mismatched subscription", async () => {
  const { owner, checkout, send, sub } = setup();
  await checkout();
  sub.latest_invoice.status = "open";
  await send();
  await expect(issue(owner)).rejects.toThrow();
  sub.latest_invoice.status = "paid";
  sub.items.data[0].quantity = 2;
  await send();
  expect((await billingSummary(owner)).state).toBe("price_mismatch");
});

it("reviews changes on the existing subscription and releases unused reservations", async () => {
  const { owner, sub, price, checkout, send } = setup();
  await checkout();
  await send();
  const origin = "https://example.test";
  api.billingPortal.sessions.create.mockResolvedValue({
    url: "https://billing.stripe.com/session/test",
    livemode: false,
  });
  await softwarePortal(owner, origin);
  expect(api.billingPortal.sessions.create).toHaveBeenCalledWith(
    expect.objectContaining({
      flow_data: expect.objectContaining({ type: "payment_method_update" }),
    }),
  );
  const bigger = { ...price, id: "price_3year", unit_amount: 7000 };
  api.prices.retrieve.mockResolvedValue(bigger);
  await softwarePortal(owner, origin, { machines: 3, period: "year" });
  expect((await billingSummary(owner)).machines).toBe(1);
  sub.items.data[0].price = bigger;
  await send();
  expect((await billingSummary(owner)).machines).toBe(3);
  const id = await enroll(await issue(owner), "f".repeat(64), "PC");
  expect(id).toBeTruthy();
  api.prices.retrieve.mockResolvedValue(price);
  await softwarePortal(owner, origin, { machines: 1, period: "year" });
  await expect(issue(owner)).rejects.toThrow();
  await refreshSoftware(owner, true);
  const token = await issue(owner);
  await enroll(token, "e".repeat(64), "VPS");
  await expect(
    softwarePortal(owner, origin, { machines: 1, period: "year" }),
  ).rejects.toThrow();
  expect(api.checkout.sessions.create).toHaveBeenCalledTimes(1);
});

it("respects a full refund through duplicate deliveries until the next paid invoice", async () => {
  const { owner, sub, checkout, send } = setup();
  await checkout();
  await send();
  const charge = {
    customer: sub.customer,
    refunded: true,
    payment_intent: "pi_test",
  };
  api.invoicePayments.list.mockResolvedValue({ data: [{ invoice: "in_1" }] });
  expect(await send("charge.refunded", { ...charge, refunded: false })).toBe(
    false,
  );
  await send("charge.refunded", charge);
  await send();
  expect((await billingSummary(owner)).state).toBe("refunded");
  await expect(issue(owner)).rejects.toThrow();
  sub.latest_invoice.id = "in_2";
  await send();
  expect(await send("charge.refunded", charge)).toBe(false);
  expect((await billingSummary(owner)).state).toBe("active");
});
it("closing new sales preserves renewal controls for existing licenses", async () => {
  const { owner, checkout, send } = setup();
  await checkout();
  await send();
  vi.stubEnv("SELF_HOSTED_SALES", "0");
  expect(await softwareCheckoutEnabled()).toBe(false);
  await expect(checkout()).rejects.toThrow();
  expect((await changeRenewal(owner, true)).renewalOff).toBe(true);
});
