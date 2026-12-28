import Stripe from "stripe";
import { chargeFees } from "./processingFees";
import dbConnect from "@/lib/db";
import DedicatedCapacityHold from "@/lib/models/DedicatedCapacityHold";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import { Passes } from "@/lib/multiPass/store";
import { Accounts } from "@/lib/selfHosted/registry";
import { dailyRows, stateReader } from "./compute";
import { annualMinor, holdId, invoiceSubscription, linePrice, PRODUCTS, toHistory, type Hold, type RawBilling } from "./stripeHistory";

export const SCHEMA = "nucleas.subscriptions.v1";
/** 100 records a page. Beyond this the live read is too slow and needs a stored copy. */
const MAX_RECORDS = 10_000;

async function all<T>(list: AsyncIterable<T>, what: string): Promise<T[]> {
  const out: T[] = [];
  for await (const item of list) {
    out.push(item);
    // Never return a partial history: missing payments would look like zero.
    if (out.length > MAX_RECORDS) throw new Error(`Too many ${what} to report live`);
  }
  return out;
}

/** Read-only. Every total is rebuilt from Stripe, so late corrections need no log. */
export async function readBilling(api: Stripe): Promise<RawBilling> {
  const page = { limit: 100 };
  const [subscriptions, invoices, invoicePayments, refunds, disputes] = await Promise.all([
    all(api.subscriptions.list({ ...page, status: "all" }), "subscriptions"),
    all(api.invoices.list(page), "invoices"),
    all(api.invoicePayments.list({ ...page, status: "paid" }), "payments"),
    all(api.refunds.list(page), "refunds"),
    all(api.disputes.list(page), "disputes"),
  ]);
  const ours = invoices.filter(invoiceSubscription);
  for (const invoice of ours) if (invoice.lines.has_more)
    invoice.lines.data = await all(api.invoices.listLineItems(invoice.id!, page), "invoice lines");
  const prices = new Map<string, Stripe.Price>();
  for (const s of subscriptions) for (const item of s.items.data) prices.set(item.price.id, item.price);
  const missing = new Set(ours.flatMap((i) => i.lines.data.map(linePrice)).filter((id): id is string => !!id && !prices.has(id)));
  for (const id of missing) prices.set(id, await api.prices.retrieve(id));

  const ids = subscriptions.map(holdId).filter((id): id is string => /^[a-f\d]{24}$/i.test(id ?? ""));
  const holds = await DedicatedCapacityHold.find({ _id: { $in: ids } }).select("userId tier regionKey slots stripePriceId").lean();
  return {
    subscriptions, invoices: ours, invoicePayments, refunds, disputes, prices,
    holds: new Map(holds.map((h): [string, Hold] => [String(h._id), {
      owner: String(h.userId), tier: h.tier, region: h.regionKey, slots: h.slots, priceId: h.stripePriceId ?? null,
    }])),
  };
}

/** People with access nobody pays for, right now. Someone who also pays is not complimentary. */
async function complimentary(paying: Map<string, Set<string>>, now: Date) {
  const [passes, arena, licenses] = await Promise.all([
    Passes.find({ grantUntil: { $gt: now } }).select("_id").lean(),
    DedicatedSubscription.find({ source: "manual", status: "active" }).select("userId").lean(),
    Accounts.find({ active: true, billingKey: { $exists: false } }).select("owner").lean(),
  ]);
  const owners: Record<string, string[]> = {
    multi_pass: passes.map((p) => String(p._id)), arena: arena.map((s) => String(s.userId)), machine_license: licenses.map((a) => a.owner),
  };
  return PRODUCTS.map(({ id }) => ({ product: id, accounts: new Set(owners[id].filter((o) => !paying.get(id)?.has(o))).size }));
}

export async function subscriptionReport(from: string, to: string, now = new Date(), includeChargeFees = false) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured");
  await dbConnect();
  const api = new Stripe(key, { timeout: 15_000, maxNetworkRetries: 2 });
  const raw = await readBilling(api);
  const fromSeconds = Date.parse(from) / 1000, untilSeconds = Date.parse(to) / 1000 + 86400;
  let fees: ReturnType<typeof chargeFees> | undefined;
  if (includeChargeFees) {
    fees = chargeFees([]);
    if (raw.invoicePayments.some(p => (p.status_transitions.paid_at ?? 0) >= fromSeconds)) {
      try {
        // A charge can precede payment allocation. Older or unavailable
        // matches stay unknown. Do not issue a request per invoice.
        fees = chargeFees(await all(api.charges.list({ limit: 100, expand: ["data.balance_transaction"],
          created: { gte: fromSeconds - 7 * 86400, lt: untilSeconds } }), "charges"));
      } catch {
        // Missing access to charges must not mask the rest of billing.
      }
    }
  }
  const { history, plans, warnings } = toHistory(raw, fees);
  if (fees && history.payments.some(p => p.at >= fromSeconds*1000 && p.at < untilSeconds*1000 && p.chargeFeeMinor === null))
    warnings.push("Some payments have no matching USD charge fee. Affected fee and after-fee totals are unavailable.");

  const read = stateReader(history);
  const live = new Map(raw.subscriptions.map((s) => [s.id, s]));
  const paying = new Map<string, Set<string>>();
  let mismatched = 0, scheduled = 0, scheduledMinor = 0;
  for (const sub of history.subs) {
    const state = read(sub, now.getTime()), stripe = live.get(sub.id)!;
    // Independent check: the rebuilt price against what Stripe says today.
    const item = stripe.items.data[0];
    const current = item ? annualMinor(item.price, item.quantity ?? 1) : null;
    const stopped = history.stops.some((s) => s.sub === sub.id);
    if (stripe.status === "active" && !stopped && !stripe.pending_update && !stripe.discounts.length && state.term?.annualMinor !== current) mismatched++;
    if (state.status !== "paying") continue;
    paying.set(sub.product, (paying.get(sub.product) ?? new Set()).add(sub.owner));
    if (stripe.cancel_at_period_end || stripe.cancel_at) { scheduled++; scheduledMinor += state.term!.annualMinor; }
  }
  if (mismatched) warnings.push(`${mismatched} active ${mismatched === 1 ? "subscription does" : "subscriptions do"} not match the price Stripe shows today. Check before relying on recurring revenue.`);

  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  const end = to < yesterday ? to : yesterday;
  return {
    schema: SCHEMA,
    source: { id: "playbound", name: "PlayBound", environment: key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test" },
    currency: "USD",
    generatedAt: now.toISOString(),
    // The whole Stripe history is read, so a day without a row is a real zero.
    coverage: from <= end ? { from, to: end } : null,
    products: PRODUCTS,
    plans,
    rows: from <= end ? dailyRows(history, from, end) : [],
    current: {
      complimentary: await complimentary(paying, now),
      scheduledCancellations: scheduled,
      scheduledCancellationAnnualizedMinor: scheduledMinor,
    },
    warnings,
  };
}
