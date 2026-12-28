import type { Row } from "@/lib/subscriptionReport/compute";
import type { subscriptionReport } from "@/lib/subscriptionReport/report";
import { additive, type Metric, type Period } from "./analyticsReport";

type Billing = Awaited<ReturnType<typeof subscriptionReport>>;
type Scope = { product: string | null; plan: string | null; label: string };

export function billingDates(days: Period, end: string) {
  return Array.from({ length: 2 * days }, (_, i) =>
    new Date(Date.parse(end) - (2 * days - i) * 86_400_000).toISOString().slice(0, 10));
}

// Stripe supplies deduplicated totals at each level. Adding plan rows would
// double-count people with more than one subscription.
export function financeReport(data: Billing, dates: string[], product?: string, plan?: string) {
  if (!data.coverage || data.coverage.from > dates[0] || data.coverage.to < dates.at(-1)!)
    throw new Error("Incomplete billing history");
  const scopes: Scope[] = [{ product: null, plan: null, label: "All subscriptions" }];
  for (const p of data.products) {
    scopes.push({ product: p.id, plan: null, label: p.name });
    const plans = data.plans.filter(item => item.product === p.id);
    for (const item of plans) {
      const term = item.intervalCount === 1 ? item.interval : item.intervalCount + " " + item.interval + "s";
      scopes.push({ product: p.id, plan: item.id, label: item.name + " · per " + term });
    }
    if (!plans.some(item => item.id === "other") && data.rows.some(row => row.product === p.id && row.plan === "other"))
      scopes.push({ product: p.id, plan: "other", label: "Unrecognized price" });
  }
  const selected = scopes.find(s => s.product === (product || null) && s.plan === (plan || null)) ?? scopes[0];
  const index = new Map(data.rows.map(row => [JSON.stringify([row.product, row.plan, row.date]), row]));
  const series = (scope: Scope) => dates.map(date => index.get(JSON.stringify([scope.product, scope.plan, date])));
  const rows = series(selected);
  const n = dates.length / 2;
  const metrics: Metric[] = [];
  function metric(group: string, key: string, label: string, description: string, read: (row: Row) => number, divisor = 1, snapshot = false) {
    const daily = rows.map(row => row ? read(row) : 0);
    const m = additive(key, label, description, daily);
    if (snapshot) m.totals = [daily[n-1], daily[2*n-1]];
    if (divisor !== 1) {
      m.unit = "usd";
      m.daily = daily.map(v => v / divisor);
      m.totals = [m.totals[0]! / divisor, m.totals[1]! / divisor];
    }
    metrics.push({ ...m, group });
  }
  metric("Customers", "paying", "Paying subscribers", "Distinct paying accounts at the end of each period. Complimentary access and unpaid renewals are excluded.", r => r.accounts, 1, true);
  metric("Revenue", "mrr", "Monthly recurring (MRR)", "Annualized value of paying subscriptions divided by 12 at period end. Based on the most recent paid price.", r => r.annualizedMinor, 1200, true);
  metric("Revenue", "arr", "Annual recurring (ARR)", "Annualized recurring value of paying subscriptions at period end.", r => r.annualizedMinor, 100, true);
  metric("Revenue", "net", "Net collections", "Payments less successful refunds, excluding tax. Disputes are shown separately. Processing fees and operating costs are excluded.", r => r.collectedMinor - r.refundedMinor, 100);
  metric("Payments", "gross", "Collected", "Paid subscription invoices excluding tax, before refunds.", r => r.collectedMinor, 100);
  for (const net of [false, true]) {
    const daily = rows.map(row => {
      if (!row) return 0;
      if (row.chargeFeeMinor === null || (row.chargeFeeMinor === undefined && row.collectedMinor > 0)) return null;
      const fee = row.chargeFeeMinor ?? 0;
      return net ? row.collectedMinor - row.refundedMinor - fee : fee;
    });
    const m = additive(net ? "afterFees" : "fees", net ? "After fees" : "Charge fees", net
      ? "Collections less refunds and matched charge fees, excluding tax. Disputes and operating costs are separate."
      : "Stripe fees from matching USD charge balance transactions by payment date. Incomplete matches leave a gap.", daily);
    const dollars = (v: number | null) => v === null ? null : v / 100;
    metrics.push({ ...m, daily: daily.map(dollars), totals: [dollars(m.totals[0]),dollars(m.totals[1])], group:"Payments", unit:"usd" });
  }
  metric("Payments", "refunds", "Refunded", "Successful subscription refunds excluding tax.", r => r.refundedMinor, 100);
  metric("Payments", "disputes", "Disputed", "Open or lost subscription disputes by creation date, excluding tax.", r => r.disputedMinor, 100);
  metric("Payments", "tax", "Net tax", "Tax collected less tax refunded.", r => r.taxMinor, 100);
  metric("Customers", "contracts", "Subscriptions", "Paying subscriptions at period end. A subscriber may hold more than one.", r => r.subscriptions, 1, true);
  if (selected.product) metric("Customers", "capacity", "Paid capacity", "Total paid capacity at period end in " + data.products.find(p => p.id === selected.product)!.capacityUnit + "s.", r => r.capacity, 1, true);
  // The billing source measures lifecycle changes at account and product
  // level only. Do not show false zeroes or treat plan switches as churn.
  if (!selected.plan) {
    metric("Customers", "new", "New subscribers", "Accounts starting a paid relationship for the first time in this scope.", r => r.newAccounts);
    metric("Customers", "returned", "Reactivated", "Previous customers returning after a gap.", r => r.returnedAccounts);
    metric("Customers", "lost", "Lost subscribers", "Accounts losing their last subscription in this scope. At-risk accounts are still in renewal.", r => r.lostAccounts);
    metric("Renewals", "up", "Value increases", "Existing subscriptions that moved to a higher annualized price.", r => r.valueIncreases);
    metric("Renewals", "down", "Value decreases", "Existing subscriptions that moved to a lower annualized price.", r => r.valueDecreases);
    metric("Renewals", "failed", "Failed renewals", "Subscriptions entering renewal risk.", r => r.failedRenewals);
  }
  metric("Renewals", "risk", "At-risk accounts", "Accounts with an unpaid renewal at period end.", r => r.atRiskAccounts, 1, true);
  metric("Renewals", "riskValue", "At-risk ARR", "Annualized value of subscriptions awaiting renewal payment at period end.", r => r.atRiskAnnualizedMinor, 100, true);
  const table = scopes.map(scope => {
    const days = series(scope);
    function period(i: number) {
      const end = days[i+n-1];
      return { accounts: end?.accounts ?? 0, mrr: (end?.annualizedMinor ?? 0) / 1200,
        net: days.slice(i,i+n).reduce((sum,r) => sum + (r ? r.collectedMinor - r.refundedMinor : 0), 0) / 100 };
    }
    return { ...scope, current: period(n), previous: period(0), selected: scope === selected };
  });
  return { selected, metrics, table };
}
