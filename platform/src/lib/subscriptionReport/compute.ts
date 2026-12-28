/**
 * Turns billing history into finished daily totals. Pure: no Stripe, no
 * database, no clock. Contract: docs/subscription-analytics-api.md in Nucleas.
 *
 * Rules
 * - A subscription counts from its first paid invoice until Stripe ends it.
 * - Its price is the one on the latest PAID invoice, so an unpaid upgrade or a
 *   scheduled downgrade changes nothing until it takes effect.
 * - An unpaid renewal moves it to "at risk" until a later renewal is paid.
 * - Fully refunding what the customer currently has stops it counting.
 * - Recurring value is kept per YEAR in minor units: exact for monthly and
 *   yearly prices, so nothing is rounded before it is added up.
 */
export type Sub = { id: string; owner: string; product: string; endedAt: number | null };
/** Price in effect from `at` (when the invoice carrying it was paid). */
export type Term = { sub: string; at: number; plan: string; annualMinor: number; capacity: number };
export type Renewal = { sub: string; finalizedAt: number; paidAt: number | null };
/** Amounts exclude tax. */
export type Money = { sub: string; at: number; amountMinor: number; taxMinor: number; chargeFeeMinor?: number | null };
/** `at`: when what the customer currently has was fully refunded. */
export type Stop = { sub: string; at: number };
export type History = {
  subs: Sub[]; terms: Term[]; renewals: Renewal[]; stops: Stop[];
  payments: Money[]; refunds: Money[]; disputes: Money[];
};
export type Row = {
  date: string; product: string | null; plan: string | null;
  accounts: number; subscriptions: number; annualizedMinor: number; capacity: number;
  atRiskAccounts: number; atRiskAnnualizedMinor: number;
  /** Only requested by admin. Null means a payment could not be matched. */
  chargeFeeMinor?: number | null;
  collectedMinor: number; refundedMinor: number; taxMinor: number; disputedMinor: number;
  newAccounts: number; returnedAccounts: number; lostAccounts: number;
  valueIncreases: number; valueDecreases: number; failedRenewals: number;
};
export type State = { status: "none" | "paying" | "risk"; term?: Term };

const DAY = 86_400_000;
/** Renewals are normally paid seconds after they are finalized. */
const SETTLE_MS = 3_600_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function group<T extends { sub: string }>(rows: T[], order: (row: T) => number) {
  const map = new Map<string, T[]>();
  for (const row of [...rows].sort((a, b) => order(a) - order(b))) {
    const list = map.get(row.sub);
    if (list) list.push(row); else map.set(row.sub, [row]);
  }
  return map;
}

/** Where every subscription stands at one instant. */
export function stateReader(history: History) {
  const terms = group(history.terms, (r) => r.at);
  const renewals = group(history.renewals, (r) => r.finalizedAt);
  const stops = group(history.stops, (r) => r.at);
  return (sub: Sub, t: number): State => {
    if (sub.endedAt !== null && sub.endedAt < t) return { status: "none" };
    const term = terms.get(sub.id)?.findLast((r) => r.at < t);
    if (!term || term.annualMinor <= 0) return { status: "none" };
    const stop = stops.get(sub.id)?.findLast((r) => r.at < t);
    if (stop && stop.at >= term.at) return { status: "none" };
    const mine = renewals.get(sub.id) ?? [];
    const risk = mine.some((r) => r.finalizedAt + SETTLE_MS < t &&
      !mine.some((later) => later.finalizedAt >= r.finalizedAt && later.paidAt !== null && later.paidAt < t));
    return { status: risk ? "risk" : "paying", term };
  };
}

type Bucket = Row & { paying: Set<string>; risky: Set<string> };
const bucket = (date: string, product: string | null, plan: string | null): Bucket => ({
  date, product, plan, accounts: 0, subscriptions: 0, annualizedMinor: 0, capacity: 0,
  atRiskAccounts: 0, atRiskAnnualizedMinor: 0, collectedMinor: 0, refundedMinor: 0, taxMinor: 0, disputedMinor: 0,
  newAccounts: 0, returnedAccounts: 0, lostAccounts: 0, valueIncreases: 0, valueDecreases: 0, failedRenewals: 0,
  paying: new Set(), risky: new Set(),
});

/** One row per day for the company, each product and each plan. Quiet days are left out. */
export function dailyRows(history: History, from: string, to: string): Row[] {
  const read = stateReader(history);
  const subs = new Map(history.subs.map((s) => [s.id, s]));
  const terms = group(history.terms, (r) => r.at);
  const firstPaid = new Map<string, number>();
  for (const term of history.terms) {
    const sub = subs.get(term.sub);
    if (!sub || term.annualMinor <= 0) continue;
    for (const key of [sub.owner, `${sub.owner}|${sub.product}`])
      firstPaid.set(key, Math.min(firstPaid.get(key) ?? Infinity, term.at));
  }
  const out: Row[] = [];
  const start = Date.parse(`${from}T00:00:00Z`);
  let before = new Map(history.subs.map((s) => [s.id, read(s, start)]));

  for (let day = start; day <= Date.parse(`${to}T00:00:00Z`); day += DAY) {
    const date = iso(day), end = day + DAY;
    const buckets = new Map<string, Bucket>();
    const at = (product: string | null, plan: string | null) => {
      const key = `${product}|${plan}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = bucket(date, product, plan)));
      return b;
    };
    const now = new Map(history.subs.map((s) => [s.id, read(s, end)]));

    for (const sub of history.subs) {
      const was = before.get(sub.id)!, is = now.get(sub.id)!;
      if (is.term && is.status !== "none") for (const b of [at(null, null), at(sub.product, null), at(sub.product, is.term.plan)]) {
        if (is.status === "paying") {
          b.paying.add(sub.owner); b.subscriptions++; b.annualizedMinor += is.term.annualMinor; b.capacity += is.term.capacity;
        } else { b.risky.add(sub.owner); b.atRiskAnnualizedMinor += is.term.annualMinor; }
      }
      const change = was.status !== "none" && is.status !== "none" ? is.term!.annualMinor - was.term!.annualMinor : 0;
      const failed = is.status === "risk" && was.status !== "risk";
      if (change || failed) for (const b of [at(null, null), at(sub.product, null)]) {
        if (change > 0) b.valueIncreases++;
        if (change < 0) b.valueDecreases++;
        if (failed) b.failedRenewals++;
      }
    }

    // A customer is lost only when nothing paid or at risk is left, and moving
    // between plans or products is not a new customer for the company.
    const live = (states: Map<string, State>, product: string | null) => new Set(history.subs
      .filter((s) => (product === null || s.product === product) && states.get(s.id)!.status !== "none").map((s) => s.owner));
    for (const product of [null, ...new Set(history.subs.map((s) => s.product))]) {
      const had = live(before, product), has = live(now, product);
      for (const owner of has) if (!had.has(owner)) {
        const first = firstPaid.get(product === null ? owner : `${owner}|${product}`)!;
        if (first >= day) at(product, null).newAccounts++; else at(product, null).returnedAccounts++;
      }
      for (const owner of had) if (!has.has(owner)) at(product, null).lostAccounts++;
    }

    const money = (rows: Money[], add: (b: Bucket, r: Money) => void) => {
      for (const row of rows) {
        const sub = subs.get(row.sub);
        if (!sub || row.at < day || row.at >= end) continue;
        const known = terms.get(sub.id);
        const plan = (known?.findLast((t) => t.at <= row.at) ?? known?.[0])?.plan ?? "other";
        for (const b of [at(null, null), at(sub.product, null), at(sub.product, plan)]) add(b, row);
      }
    };
    money(history.payments, (b, r) => {
      b.collectedMinor += r.amountMinor;
      b.taxMinor += r.taxMinor;
      if (r.chargeFeeMinor !== undefined)
        b.chargeFeeMinor = r.chargeFeeMinor === null || b.chargeFeeMinor === null ? null : (b.chargeFeeMinor ?? 0) + r.chargeFeeMinor;
    });
    money(history.refunds, (b, r) => { b.refundedMinor += r.amountMinor; b.taxMinor -= r.taxMinor; });
    money(history.disputes, (b, r) => { b.disputedMinor += r.amountMinor; });

    for (const { paying, risky, ...row } of buckets.values())
      out.push({ ...row, accounts: paying.size, atRiskAccounts: risky.size });
    before = now;
  }
  return out;
}
