import mongoose from "mongoose";
import { subscriptionReport } from "./report";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import DedicatedCapacityHold from "@/lib/models/DedicatedCapacityHold";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import { Passes } from "@/lib/multiPass/store";
import { Accounts } from "@/lib/selfHosted/registry";

const lists = vi.hoisted(() => ({ subscriptions: [] as unknown[], invoices: [] as unknown[], payments: [] as unknown[], charges: [] as unknown[] }));
vi.mock("@/lib/db", () => ({ default: async () => mongoose }));
vi.mock("stripe", () => {
  const list = (key?: keyof typeof lists) => ({ list: () => (async function* () { if (key) yield* lists[key]; })() });
  return { default: class { subscriptions = list("subscriptions"); invoices = list("invoices"); invoicePayments = list("payments"); charges = list("charges"); refunds = list(); disputes = list(); prices = { retrieve: async () => { throw Error("unexpected"); } }; } };
});
import { GET } from "@/app/api/integrations/nucleas/subscriptions/v1/daily/route";

const token = "t".repeat(40), base = "https://playbound.club/api/integrations/nucleas/subscriptions/v1/daily";
const call = (query: string, auth = `Bearer ${token}`) => GET(new Request(`${base}?${query}`, { headers: { authorization: auth } }));
let db: MongoMemoryServer;
beforeAll(async () => { db = await MongoMemoryServer.create(); await mongoose.connect(db.getUri()); }, 60_000);
afterAll(async () => { vi.unstubAllEnvs(); await mongoose.disconnect(); await db?.stop(); });
beforeEach(() => { vi.stubEnv("NUCLEAS_SUBSCRIPTIONS_TOKEN", token); vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_x"); });

it("needs its own token and sane dates", async () => {
  expect((await call("from=2026-12-01&to=2026-12-02", "Bearer nope")).status).toBe(401);
  expect((await call("from=2026-12-03&to=2026-12-02")).status).toBe(400);
  expect((await call("from=2026-02-30&to=2026-03-02")).status).toBe(400);
  expect((await call("from=2025-01-01&to=2026-12-02")).status).toBe(400);
  vi.stubEnv("NUCLEAS_SUBSCRIPTIONS_TOKEN", "");
  expect((await call("from=2026-12-01&to=2026-12-02", "Bearer ")).status).toBe(503);
});

it("joins stores to Stripe, separates complimentary access, and exposes no customer", async () => {
  const owner = new mongoose.Types.ObjectId(), gifted = new mongoose.Types.ObjectId();
  const hold = await DedicatedCapacityHold.create({ userId: owner, tier: "pro", regionKey: "us-central", slots: 8, checkoutKey: "k", stripePriceId: "price_a", expiresAt: new Date(), state: "converted" });
  await Passes.create({ _id: String(gifted), grantSeats: 4, grantUntil: new Date(Date.now() + 1e9) });
  await DedicatedSubscription.create({ userId: owner, regionKey: "us-central", slotCapacity: 4, source: "manual" });
  await Accounts.create({ owner: String(gifted), limit: 3, active: true });
  const at = Date.now() / 1000 - 3 * 86_400, day = new Date(at * 1000).toISOString().slice(0, 10);
  const price = { id: "price_a", unit_amount: 1300, metadata: {}, transform_quantity: null, recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } };
  lists.subscriptions = [{ id: "sub_secret", status: "active", metadata: { playbound_hold_id: String(hold._id) }, ended_at: null, discounts: [], cancel_at_period_end: true, items: { data: [{ price, quantity: 1 }] } }];
  lists.invoices = [{ id: "in_secret", status: "paid", currency: "usd", billing_reason: "subscription_create", amount_paid: 1300, total: 1300, total_taxes: [], status_transitions: { finalized_at: at, paid_at: at },
    parent: { subscription_details: { subscription: "sub_secret" } }, lines: { has_more: false, data: [{ amount: 1300, quantity: 1, period: { start: at, end: at }, discount_amounts: [], pricing: { price_details: { price: "price_a" } } }] } }];
  lists.payments = [{ invoice: "in_secret", status: "paid", amount_paid: 1300, payment: { payment_intent: "pi_secret" }, status_transitions: { paid_at: at } }];
  const today = new Date().toISOString().slice(0, 10);
  const res = await call(`from=${day}&to=${today}`);
  expect(res.status).toBe(200);
  const text = await res.text(), body = JSON.parse(text);
  expect(text).not.toContain("chargeFeeMinor");
  lists.charges = [{ id:"ch", payment_intent:"pi_secret", captured:true, status:"succeeded", currency:"usd",
    amount_captured:1300, balance_transaction:{amount:1300, currency:"usd", fee:68} }];
  const admin = await subscriptionReport(day,today,new Date(),true);
  expect(admin.rows.filter(row => row.date === day).map(row => row.chargeFeeMinor)).toEqual([68,68,68]);
  expect(JSON.stringify(admin)).not.toContain("pi_secret");
  lists.charges = [];
  const incomplete = await subscriptionReport(day,today,new Date(),true);
  expect(incomplete.rows[0].chargeFeeMinor).toBeNull();
  expect(incomplete.warnings.join(" ")).toContain("charge fee");
  expect(body.source.environment).toBe("live");
  expect(body.coverage.to < today).toBe(true);
  expect(body.warnings).toEqual([]);
  expect(body.rows.find((r: { date: string; product: null }) => r.date === day && r.product === null)).toMatchObject({ accounts: 1, collectedMinor: 1300, annualizedMinor: 15600, newAccounts: 1 });
  expect(body.current).toEqual({ complimentary: [{ product: "multi_pass", accounts: 1 }, { product: "arena", accounts: 0 }, { product: "machine_license", accounts: 1 }], scheduledCancellations: 1, scheduledCancellationAnnualizedMinor: 15600 });
  for (const secret of [String(owner), String(gifted), "sub_secret", "in_secret", "pi_secret", String(hold._id)]) expect(text).not.toContain(secret);
});
