import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { dailyRows, type Row } from "./compute";
import { toHistory, type Hold, type RawBilling } from "./stripeHistory";

const s = (iso: string) => Date.parse(iso) / 1000;
const price = (id: string, cents: number, interval = "month", metadata = {}) =>
  ({ id, unit_amount: cents, currency: "usd", metadata, transform_quantity: null, recurring: { interval, interval_count: 1, usage_type: "licensed" } }) as unknown as Stripe.Price;
const pass9 = price("price_pass9", 900), pass5 = price("price_pass5", 500);
const year3 = price("price_y3", 7000, "year"), month3 = price("price_m3", 999);
const arena8 = price("price_a8", 1700, "month", { playbound_tier: "basic", slots: "8" });

function billing() {
  const raw: RawBilling = { subscriptions: [], invoices: [], invoicePayments: [], refunds: [], disputes: [], prices: new Map(), holds: new Map() };
  let n = 0;
  return {
    raw,
    sub(id: string, metadata: Record<string, string>, extra = {}) {
      raw.subscriptions.push({ id, metadata, status: "active", ended_at: null, ...extra } as unknown as Stripe.Subscription);
    },
    invoice(sub: string, p: Stripe.Price, at: string, o: { reason?: string; paid?: string | null; amount?: number; tax?: number; discount?: number; proration?: boolean; credit?: Stripe.Price } = {}) {
      raw.prices.set(p.id, p);
      const id = `in_${++n}`, paid = o.paid === undefined ? at : o.paid;
      const amount = o.amount ?? p.unit_amount! - (o.discount ?? 0) + (o.tax ?? 0);
      const line = (x: Stripe.Price, cents: number, proration: boolean, discount = 0) => ({
        amount: cents, quantity: 1, period: { start: s(at), end: s(at) + 1 }, discount_amounts: discount ? [{ amount: discount }] : [],
        pricing: { price_details: { price: x.id } }, parent: { subscription_item_details: { proration } } });
      raw.invoices.push({ id, status: paid ? "paid" : "open", currency: "usd", billing_reason: o.reason ?? "subscription_create", amount_paid: paid ? amount : 0, total: amount,
        total_taxes: o.tax ? [{ amount: o.tax }] : [], status_transitions: { finalized_at: s(at), paid_at: paid ? s(paid) : null },
        parent: { subscription_details: { subscription: sub } },
        lines: { has_more: false, data: [...(o.credit ? [line(o.credit, -100, true)] : []), line(p, p.unit_amount!, !!o.proration, o.discount)] } } as unknown as Stripe.Invoice);
      if (paid && amount > 0) raw.invoicePayments.push({ invoice: id, status: "paid", amount_paid: amount, payment: { payment_intent: `pi_${id}` }, status_transitions: { paid_at: s(paid) } } as unknown as Stripe.InvoicePayment);
      return id;
    },
    refund(invoice: string, amount: number, at: string, status = "succeeded") {
      raw.refunds.push({ amount, status, created: s(at), payment_intent: `pi_${invoice}`, charge: null } as unknown as Stripe.Refund);
    },
    rows(from: string, to: string) {
      const { history, warnings, plans } = toHistory(raw);
      const rows = dailyRows(history, from, to);
      const find = (date: string, product: string | null = null, plan: string | null = null) =>
        rows.find((r) => r.date === date && r.product === product && r.plan === plan);
      const sum = (key: keyof Row, product: string | null = null) =>
        rows.filter((r) => r.product === product && r.plan === null).reduce((t, r) => t + (r[key] as number), 0);
      return { rows, find, sum, warnings, plans };
    },
  };
}
const pass = (owner: string) => ({ product: "playbound_multi_pass", owner });
const license = (owner: string) => ({ product: "playbound_machine_license", owner });

describe("daily subscription totals", () => {
  it("matches the worked example: $69.00 net, one payer, two subscriptions, $14.83 MRR", () => {
    const b = billing();
    b.sub("sub_pass", pass("ann")); b.sub("sub_lic", license("ann"));
    b.invoice("sub_pass", pass9, "2026-12-01T09:00:00Z");
    const bought = b.invoice("sub_lic", year3, "2026-12-01T10:00:00Z");
    b.refund(bought, 1000, "2026-12-06T15:00:00Z");
    const { find, sum } = b.rows("2026-11-30", "2026-12-31");
    expect(find("2026-11-30")).toBeUndefined();
    expect(sum("collectedMinor") - sum("refundedMinor")).toBe(6900);
    expect(find("2026-12-06")).toMatchObject({ refundedMinor: 1000, collectedMinor: 0 });
    const close = find("2026-12-31")!;
    expect(close).toMatchObject({ accounts: 1, subscriptions: 2, annualizedMinor: 17800 });
    expect((close.annualizedMinor / 12 / 100).toFixed(2)).toBe("14.83");
    expect(find("2026-12-31", "machine_license")).toMatchObject({ accounts: 1, annualizedMinor: 7000, capacity: 3 });
    expect(sum("newAccounts")).toBe(1);
    expect(sum("newAccounts", "machine_license")).toBe(1);
  });

  it("attributes a plan's cash and balance to that plan, and rows add up", () => {
    const b = billing();
    b.sub("a", pass("ann")); b.sub("b", pass("bob"));
    b.invoice("a", pass9, "2026-12-01T09:00:00Z"); b.invoice("b", pass5, "2026-12-01T09:00:00Z");
    const { find } = b.rows("2026-12-01", "2026-12-01");
    expect(find("2026-12-01", "multi_pass", "slots_8")).toMatchObject({ accounts: 1, collectedMinor: 900 });
    expect(find("2026-12-01", "multi_pass", "slots_4")).toMatchObject({ accounts: 1, collectedMinor: 500 });
    expect(find("2026-12-01")).toMatchObject({ accounts: 2, collectedMinor: 1400 });
  });

  it("moves a failed renewal to at risk and back without inventing churn", () => {
    const b = billing();
    b.sub("a", pass("ann"));
    b.invoice("a", pass9, "2026-11-10T09:00:00Z");
    b.invoice("a", pass9, "2026-12-10T09:00:00Z", { reason: "subscription_cycle", paid: "2026-12-12T09:00:00Z" });
    const { find, sum } = b.rows("2026-12-01", "2026-12-31");
    expect(find("2026-12-09")).toMatchObject({ accounts: 1, atRiskAccounts: 0 });
    expect(find("2026-12-10")).toMatchObject({ accounts: 0, annualizedMinor: 0, atRiskAccounts: 1, atRiskAnnualizedMinor: 10800, failedRenewals: 1, collectedMinor: 0 });
    expect(find("2026-12-12")).toMatchObject({ accounts: 1, atRiskAccounts: 0, collectedMinor: 900 });
    expect([sum("lostAccounts"), sum("newAccounts"), sum("returnedAccounts"), sum("failedRenewals")]).toEqual([0, 0, 0, 1]);
  });

  it("does not call a renewal paid minutes after midnight at risk", () => {
    const b = billing();
    b.sub("a", pass("ann"));
    b.invoice("a", pass9, "2026-11-10T09:00:00Z");
    b.invoice("a", pass9, "2026-12-10T23:58:00Z", { reason: "subscription_cycle", paid: "2026-12-11T00:02:00Z" });
    expect(b.rows("2026-12-10", "2026-12-10").find("2026-12-10")).toMatchObject({ accounts: 1, atRiskAccounts: 0 });
  });

  it("counts a loss only when the last subscription ends, and a return as a return", () => {
    const b = billing();
    b.sub("a", pass("ann"), { status: "canceled", ended_at: s("2026-12-05T09:00:00Z") });
    b.sub("b", license("ann"), { status: "canceled", ended_at: s("2026-12-08T09:00:00Z") });
    b.sub("c", pass("ann"));
    b.invoice("a", pass9, "2026-11-05T09:00:00Z"); b.invoice("b", month3, "2026-11-08T09:00:00Z"); b.invoice("c", pass5, "2026-12-20T09:00:00Z");
    const { find, sum } = b.rows("2026-12-01", "2026-12-31");
    expect(find("2026-12-05")).toMatchObject({ accounts: 1, lostAccounts: 0 });
    expect(find("2026-12-05", "multi_pass")).toMatchObject({ lostAccounts: 1 });
    expect(find("2026-12-08")).toMatchObject({ lostAccounts: 1 });
    expect(find("2026-12-20")).toMatchObject({ returnedAccounts: 1, newAccounts: 0 });
    expect(sum("newAccounts")).toBe(0);
  });

  it("applies an upgrade when paid, not while it is pending", () => {
    const b = billing();
    b.sub("a", pass("ann"));
    b.invoice("a", pass5, "2026-12-01T09:00:00Z");
    b.invoice("a", pass9, "2026-12-03T09:00:00Z", { reason: "subscription_update", paid: "2026-12-05T09:00:00Z", amount: 350, proration: true, credit: pass5 });
    const { find } = b.rows("2026-12-01", "2026-12-06");
    expect(find("2026-12-04")).toMatchObject({ annualizedMinor: 6000, atRiskAccounts: 0, valueIncreases: 0 });
    expect(find("2026-12-05")).toMatchObject({ annualizedMinor: 10800, valueIncreases: 1, collectedMinor: 350, newAccounts: 0 });
  });

  it("stops counting a fully refunded license even though Stripe still calls it active", () => {
    const b = billing();
    b.sub("a", license("ann"));
    const id = b.invoice("a", year3, "2026-12-01T10:00:00Z");
    b.refund(id, 3000, "2026-12-03T10:00:00Z"); b.refund(id, 4000, "2026-12-04T10:00:00Z");
    const { find, sum } = b.rows("2026-12-01", "2026-12-05");
    expect(find("2026-12-03")).toMatchObject({ accounts: 1, annualizedMinor: 7000 });
    expect(find("2026-12-04")).toMatchObject({ accounts: 0, annualizedMinor: 0, lostAccounts: 1 });
    expect(sum("collectedMinor") - sum("refundedMinor")).toBe(0);
  });

  it("dates a refund on the day it happened, excludes tax, and ignores one that has not succeeded", () => {
    const b = billing();
    b.sub("a", pass("ann"));
    const id = b.invoice("a", pass9, "2026-10-01T09:00:00Z", { tax: 90 });
    b.refund(id, 495, "2026-12-02T09:00:00Z"); b.refund(id, 100, "2026-12-02T09:00:00Z", "pending");
    expect(b.rows("2026-10-01", "2026-10-01").find("2026-10-01")).toMatchObject({ collectedMinor: 900, taxMinor: 90 });
    expect(b.rows("2026-12-02", "2026-12-02").find("2026-12-02")).toMatchObject({ refundedMinor: 450, taxMinor: -45, collectedMinor: 0 });
  });

  it("reads Arena owners and packages from the booking and price, across regions", () => {
    const b = billing();
    const hold: Hold = { owner: "ann", tier: "basic", region: "us-central", slots: 4, priceId: "price_old" };
    b.raw.holds.set("h1", hold);
    b.sub("a", { playbound_hold_id: "h1" }); b.sub("p", pass("ann"));
    b.invoice("a", arena8, "2026-12-01T09:00:00Z"); b.invoice("p", pass5, "2026-12-01T09:00:00Z");
    const { find, plans } = b.rows("2026-12-01", "2026-12-01");
    expect(find("2026-12-01")).toMatchObject({ accounts: 1, subscriptions: 2 });
    expect(find("2026-12-01", "arena", "basic_8_us-central")).toMatchObject({ capacity: 8, annualizedMinor: 20400 });
    expect(plans.find((p) => p.product === "arena")?.name).toBe("Basic, 8 slots, US Central");
  });

  it("leaves out and reports what it cannot identify", () => {
    const b = billing();
    b.sub("other", {}); b.sub("a", pass("ann"));
    b.invoice("other", pass9, "2026-12-01T09:00:00Z"); b.invoice("a", pass9, "2026-12-01T09:00:00Z", { discount: 450 });
    b.refund("in_unrelated", 500, "2026-12-01T10:00:00Z");
    const { find, warnings } = b.rows("2026-12-01", "2026-12-01");
    expect(find("2026-12-01")).toMatchObject({ accounts: 1, collectedMinor: 450, refundedMinor: 0, annualizedMinor: 5400 });
    expect(warnings.join(" ")).toMatch(/1 Stripe subscription is not linked/);
    expect(warnings.join(" ")).toMatch(/discount/);
  });

  it("gives a day the same totals however the window is cut", () => {
    const b = billing();
    b.sub("a", pass("ann")); b.invoice("a", pass9, "2026-12-01T09:00:00Z");
    b.invoice("a", pass9, "2027-01-01T09:00:00Z", { reason: "subscription_cycle", paid: null });
    const wide = b.rows("2026-11-01", "2027-01-05"), narrow = b.rows("2027-01-01", "2027-01-02");
    for (const day of ["2027-01-01", "2027-01-02"]) expect(narrow.find(day)).toEqual(wide.find(day));
  });
});
