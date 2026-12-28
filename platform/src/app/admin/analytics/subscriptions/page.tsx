import { connection } from "next/server";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { subscriptionReport } from "@/lib/subscriptionReport/report";
import { billingDates, financeReport } from "@/lib/admin/analyticsFinance";
import { periodFor, formatValue, routes } from "@/lib/admin/analyticsReport";
import { AnalyticsRange, AnalyticsTrend } from "@/components/admin/AnalyticsTrend";

// Switching plan, type or period reuses one aggregate Stripe read. No customer
// records, payment IDs or authentication data enter this cache.
const billing = unstable_cache(async (end: string) => {
  const dates = billingDates(90, end);
  return subscriptionReport(dates[0], dates.at(-1)!, new Date(), true);
}, ["analytics-subscription-summary-v2"], { revalidate: 900 });

const money = (value: number) => formatValue(value, { unit: "usd" });
const card = "min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5";
type Options = { days?: string; product?: string; plan?: string; metric?: string };

export default async function Subscriptions({ searchParams }: { searchParams: Promise<Options> }) {
  await connection();
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== "admin") return <p className="p-6">Only administrators can view billing reports.</p>;
  const options = await searchParams;
  const days = periodFor(options.days);
  const end = new Date().toISOString().slice(0, 10);
  const dates = billingDates(days, end);
  const report = await billing(end).then(data => ({ data, ...financeReport(data, dates, options.product, options.plan) })).catch(() => null);
  const href = (product: string | null, plan: string | null) => {
    const params = new URLSearchParams({ days: String(days) });
    if (product) params.set("product", product);
    if (plan) params.set("plan", plan);
    return routes.subscriptions + "?" + params;
  };
  const short = (date: string) => new Date(date).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  const product = report?.data.products.find(p => p.id === report.selected.product);
  return <main className="min-w-0 space-y-5 px-4 py-6 sm:px-6 lg:px-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-3xl font-extrabold tracking-tight">Subscriptions</h1>
        <p className="mt-1 text-sm text-muted-foreground">{short(dates[days])} – {short(dates.at(-1)!)} vs {short(dates[0])} – {short(dates[days-1])} · {days} complete UTC days · USD</p>
      </div>
      <AnalyticsRange view="subscriptions" days={days} tz="UTC" />
    </header>
    {!report ? <p role="alert" className={card}>Billing history is unavailable. Check the Stripe connection and try again. No estimates are shown.</p> : <>
      {report.data.source.environment !== "live" && <p role="status" className="rounded-lg bg-secondary p-3 font-bold">Stripe test data</p>}
      {report.data.warnings.map(message => <p key={message} role="status" className="text-sm text-amber-500">{message}</p>)}
      <section className={card}>
        <h2 className="text-lg font-bold">Subscribers by type and plan</h2>
        <p className="mb-3 text-sm text-muted-foreground">Choose a row for its financials. Previous values appear below current ones. Each total counts a person once.</p>
        <div className="overflow-x-auto"><table className="w-full text-right text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Subscription</th><th>Subscribers</th><th>MRR</th><th>Net collected</th></tr></thead>
          <tbody>{report.table.map(row => <tr key={href(row.product,row.plan)} className={"border-t border-border " + (row.selected ? "bg-primary/10 text-foreground" : "hover:bg-secondary/50")}>
            <th className={"text-left " + (row.plan ? "pl-5 font-normal" : "pl-1 font-bold")}>
              <Link prefetch={false} aria-current={row.selected ? "page" : undefined} className="block py-3 hover:underline" href={href(row.product,row.plan) + "#financials"}>{row.label} →</Link>
            </th>
            {(["accounts","mrr","net"] as const).map(key => {
              const fmt = key === "accounts" ? (v: number) => v.toLocaleString("en-US") : money;
              return <td key={key} className="px-1 py-1">{fmt(row.current[key])}<small className="block text-muted-foreground">{fmt(row.previous[key])}</small></td>;
            })}
          </tr>)}</tbody>
        </table></div>
      </section>
      <h2 id="financials" className="scroll-mt-24 text-xl font-bold">{report.selected.plan && product ? product.name + " · " : ""}{report.selected.label}</h2>
      {report.selected.plan && <p className="text-sm text-muted-foreground">Select the subscription type above for customer growth, losses and plan changes.</p>}
      <AnalyticsTrend dates={dates} metrics={report.metrics}/>
      <section className={card}>
        <h2 className="font-bold">Across all subscriptions now</h2>
        <p className="my-2 text-sm">{report.data.current.scheduledCancellations} scheduled cancellations · {money(report.data.current.scheduledCancellationAnnualizedMinor / 100)} in annual recurring value</p>
        <p className="text-sm text-muted-foreground">Complimentary access · {report.data.current.complimentary.map(row => report.data.products.find(p => p.id === row.product)?.name + " " + row.accounts).join(" · ")}</p>
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">Stripe · {new Date(report.data.generatedAt).toLocaleString("en-US", {timeZone:"UTC"})} UTC. Net collections exclude tax and subtract refunds. Disputes are separate. After-fee collections also subtract matched charge fees. Payouts, dispute fees and operating costs are excluded.</p>
      </section>
    </>}
  </main>;
}
