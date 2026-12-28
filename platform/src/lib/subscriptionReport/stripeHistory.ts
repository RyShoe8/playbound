import type Stripe from "stripe";
import { legacyPlan, plans } from "@/lib/multiPass/plans";
import { plans as machinePlans } from "@/lib/selfHosted/registry";
import type { History, Money, Sub, Term } from "./compute";

export type PlanInfo = { id: string; product: string; name: string; interval: string; intervalCount: number; capacity: number };
/** The immutable booking behind an Arena checkout. */
export type Hold = { owner: string; tier: string; region: string; slots: number; priceId: string | null };
export type RawBilling = {
  subscriptions: Stripe.Subscription[]; invoices: Stripe.Invoice[]; invoicePayments: Stripe.InvoicePayment[];
  refunds: Stripe.Refund[]; disputes: Stripe.Dispute[]; prices: Map<string, Stripe.Price>; holds: Map<string, Hold>;
};

export const PRODUCTS = [
  { id: "multi_pass", name: "Multi Pass", capacityUnit: "party slot" },
  { id: "arena", name: "Arena", capacityUnit: "server slot" },
  { id: "machine_license", name: "Forge + Orbit", capacityUnit: "machine" },
];
const PER_YEAR: Record<string, number> = { day: 365, week: 52, month: 12, year: 1 };
const ref = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id);
const ms = (seconds: number) => seconds * 1000;
const title = (v: string) => v.split(/[-_]/).map((w) => (w === "us" || w === "eu" ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
export const holdId = (sub: Stripe.Subscription) => sub.metadata.playbound_hold_id as string | undefined;
export const invoiceSubscription = (invoice: Stripe.Invoice) => ref(invoice.parent?.subscription_details?.subscription);
export const linePrice = (line: Stripe.InvoiceLineItem) => ref(line.pricing?.price_details?.price);

export function annualMinor(price: Stripe.Price, quantity: number): number | null {
  const unit = price.unit_amount, every = price.recurring;
  const perYear = every && PER_YEAR[every.interval];
  if (unit === null || !every || !perYear || every.usage_type !== "licensed" || price.transform_quantity) return null;
  return Math.round((unit * quantity * perYear) / every.interval_count);
}

function identify(sub: Stripe.Subscription, holds: Map<string, Hold>): { product: string; owner: string } | null {
  const { product, owner } = sub.metadata;
  if (product === "playbound_multi_pass" && owner) return { product: "multi_pass", owner };
  if (product === "playbound_machine_license" && owner) return { product: "machine_license", owner };
  const hold = holds.get(holdId(sub) ?? "");
  return hold ? { product: "arena", owner: hold.owner } : null;
}

function describePlan(product: string, price: Stripe.Price, hold?: Hold): PlanInfo {
  const interval = price.recurring?.interval ?? "month", intervalCount = price.recurring?.interval_count ?? 1;
  const base = { product, interval, intervalCount };
  if (product === "multi_pass") {
    const plan = [...plans, legacyPlan].find((p) => p.cents === price.unit_amount);
    if (plan) return { ...base, id: `slots_${plan.seats}`, name: `${plan.seats} extra slots`, capacity: plan.seats };
  }
  if (product === "machine_license") {
    const plan = machinePlans.find((p) => (interval === "year" ? p.yearly : p.monthly) === price.unit_amount);
    if (plan) return { ...base, id: `machines_${plan.machines}_${interval}`, name: `${plan.machines} ${plan.machines === 1 ? "machine" : "machines"}, ${interval}ly`, capacity: plan.machines };
  }
  if (product === "arena" && hold) {
    const slots = Number(price.metadata.slots) || (price.id === hold.priceId ? hold.slots : 0);
    const tier = price.metadata.playbound_tier || hold.tier;
    if (slots) return { ...base, id: `${tier}_${slots}_${hold.region}`, name: `${title(tier)}, ${slots} slots, ${title(hold.region)}`, capacity: slots };
  }
  return { ...base, id: "other", name: "Unrecognized price", capacity: 0 };
}

/** The line that says what the customer has from this invoice on. */
function currentLine(invoice: Stripe.Invoice) {
  const proration = (l: Stripe.InvoiceLineItem) =>
    !!(l.parent?.subscription_item_details?.proration || l.parent?.invoice_item_details?.proration);
  return invoice.lines.data
    .filter((l) => linePrice(l) && l.amount >= 0)
    .sort((a, b) => Number(proration(a)) - Number(proration(b)) || b.period.start - a.period.start || b.amount - a.amount)[0];
}

export function toHistory(raw: RawBilling, feeFor?: (id: string, amount: number) => number | null) {
  const warnings: string[] = [];
  const plans = new Map<string, PlanInfo>();
  const history: History = { subs: [], terms: [], renewals: [], stops: [], payments: [], refunds: [], disputes: [] };
  const known = new Map<string, Sub & { hold?: Hold }>();
  let unknown = 0;
  for (const s of raw.subscriptions) {
    const who = identify(s, raw.holds);
    if (!who) { if (s.status !== "incomplete_expired" && s.status !== "incomplete") unknown++; continue; }
    const sub = { id: s.id, ...who, endedAt: s.ended_at ? ms(s.ended_at) : null };
    history.subs.push(sub);
    known.set(s.id, { ...sub, hold: raw.holds.get(holdId(s) ?? "") });
  }
  if (unknown) warnings.push(`${unknown} Stripe ${unknown === 1 ? "subscription is" : "subscriptions are"} not linked to a PlayBound product or owner and ${unknown === 1 ? "is" : "are"} left out.`);

  const invoices = new Map<string, Stripe.Invoice>();
  let discounted = 0, unpriced = 0, otherCurrency = 0;
  const paidInvoices = new Map<string, { at: number; invoice: Stripe.Invoice; product: string }[]>();
  for (const invoice of raw.invoices) {
    const sub = known.get(invoiceSubscription(invoice) ?? "");
    if (!sub || invoice.status === "draft") continue;
    if (invoice.currency !== "usd") { otherCurrency++; continue; }
    invoices.set(invoice.id!, invoice);
    const { finalized_at, paid_at } = invoice.status_transitions;
    const paidAt = invoice.status === "paid" && paid_at ? ms(paid_at) : null;
    if (invoice.billing_reason === "subscription_cycle" && finalized_at)
      history.renewals.push({ sub: sub.id, finalizedAt: ms(finalized_at), paidAt });
    if (paidAt === null) continue;
    if (invoice.amount_paid > 0) paidInvoices.set(sub.id, [...(paidInvoices.get(sub.id) ?? []), { at: paidAt, invoice, product: sub.product }]);
    const line = currentLine(invoice);
    const price = line && raw.prices.get(linePrice(line)!);
    const annual = price && annualMinor(price, line.quantity ?? 1);
    if (!price || annual === null || annual === undefined) { unpriced++; continue; }
    const plan = describePlan(sub.product, price, sub.hold);
    plans.set(`${plan.product}|${plan.id}`, plan);
    // A discount on the renewal lowers its recurring value in proportion.
    const discount = (line.discount_amounts ?? []).reduce((n, d) => n + d.amount, 0);
    if (discount) discounted++;
    const value = discount && line.amount > 0 ? Math.round(annual * (1 - discount / line.amount)) : annual;
    history.terms.push({ sub: sub.id, at: paidAt, plan: plan.id, annualMinor: value, capacity: plan.capacity } satisfies Term);
  }
  if (discounted) warnings.push(`${discounted} paid ${discounted === 1 ? "invoice carries" : "invoices carry"} a discount. Recurring value follows the discounted price, including one-time discounts.`);
  if (unpriced) warnings.push(`${unpriced} paid ${unpriced === 1 ? "invoice has" : "invoices have"} no recognizable recurring price. Its cash is counted, its recurring value is not.`);
  if (otherCurrency) warnings.push(`${otherCurrency} ${otherCurrency === 1 ? "invoice is" : "invoices are"} not in USD and left out.`);

  // Allocations say which payment settled which invoice, and when.
  const byPayment = new Map<string, Stripe.Invoice>();
  let outOfBand = 0;
  const paidWith = (p: Stripe.InvoicePayment) => ref(p.payment.payment_intent) ?? ref(p.payment.charge);
  const split = (invoice: Stripe.Invoice, amount: number) => {
    const tax = (invoice.total_taxes ?? []).reduce((n, t) => n + t.amount, 0);
    const taxMinor = invoice.total > 0 ? Math.round((amount * tax) / invoice.total) : 0;
    return { amountMinor: amount - taxMinor, taxMinor };
  };
  for (const p of raw.invoicePayments) {
    const invoice = invoices.get(ref(p.invoice) ?? "");
    if (!invoice || p.status !== "paid" || !p.amount_paid || !p.status_transitions.paid_at) continue;
    const id = paidWith(p);
    if (!id) { outOfBand++; continue; }
    byPayment.set(id, invoice);
    history.payments.push({ sub: invoiceSubscription(invoice)!, at: ms(p.status_transitions.paid_at), ...split(invoice, p.amount_paid),
      ...(feeFor ? { chargeFeeMinor: feeFor(id, p.amount_paid) } : {}) });
  }
  if (outOfBand) warnings.push(`${outOfBand} ${outOfBand === 1 ? "payment was" : "payments were"} recorded outside Stripe and left out of collections.`);

  const attributed = (row: { payment_intent: unknown; charge: unknown; amount: number; created: number }): (Money & { invoice: Stripe.Invoice }) | null => {
    const invoice = byPayment.get(ref(row.payment_intent as string) ?? "") ?? byPayment.get(ref(row.charge as string) ?? "");
    return invoice ? { sub: invoiceSubscription(invoice)!, at: ms(row.created), ...split(invoice, row.amount), invoice } : null;
  };
  const refunded = new Map<string, number>();
  for (const r of [...raw.refunds].sort((a, b) => a.created - b.created)) {
    if (r.status !== "succeeded") continue;
    const row = attributed(r);
    if (!row) continue; // Not a subscription payment.
    const { invoice, ...money } = row;
    history.refunds.push(money);
    const total = (refunded.get(invoice.id!) ?? 0) + r.amount;
    refunded.set(invoice.id!, total);
    if (total < invoice.amount_paid) continue;
    // PlayBound switches off a license whose latest invoice is fully refunded,
    // while Stripe still calls it active. Refunding only an upgrade leaves the
    // other products' original purchase in place.
    const latest = paidInvoices.get(money.sub)?.filter((x) => x.at <= money.at).sort((a, b) => a.at - b.at).at(-1);
    if (latest?.invoice.id === invoice.id && (latest?.product === "machine_license" || invoice.billing_reason !== "subscription_update"))
      history.stops.push({ sub: money.sub, at: money.at });
  }
  for (const d of raw.disputes) {
    if (d.status === "won" || d.status === "prevented" || d.status.startsWith("warning_")) continue;
    const row = attributed(d);
    if (row) history.disputes.push({ sub: row.sub, at: row.at, amountMinor: row.amountMinor, taxMinor: row.taxMinor });
  }
  return { history, plans: [...plans.values()], warnings };
}
