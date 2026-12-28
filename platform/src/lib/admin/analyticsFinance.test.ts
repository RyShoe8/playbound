import { chargeFees } from "@/lib/subscriptionReport/processingFees";
import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { dailyRows, type History } from "@/lib/subscriptionReport/compute";
import { billingDates, financeReport } from "./analyticsFinance";
import { changeLabel, formatValue, periodFor, periods } from "./analyticsReport";
import { journeyPath } from "./analyticsPeople";

describe("subscription comparisons", () => {
  const dates = billingDates(7, "2026-03-15");
  const start = Date.parse(dates[0]), split = Date.parse(dates[7]);
  const history: History = {
    subs: ["a","b"].map(id => ({ id, owner:"same", product:"multi_pass", endedAt:null })),
    terms: [
      { sub:"a", at:start, plan:"two", annualMinor:12000, capacity:2 },
      { sub:"b", at:split, plan:"four", annualMinor:24000, capacity:4 },
    ],
    payments:[{sub:"a",at:start,amountMinor:1000,taxMinor:100,chargeFeeMinor:62},{sub:"b",at:split,amountMinor:2000,taxMinor:200}],
    refunds:[{sub:"b",at:split+1,amountMinor:200,taxMinor:20}],
    disputes:[{sub:"a",at:split+2,amountMinor:70,taxMinor:7}],
    stops:[], renewals:[],
  };
  const data: Parameters<typeof financeReport>[0] = {
    coverage:{from:dates[0],to:dates.at(-1)!}, schema:"nucleas.subscriptions.v1", generatedAt:"", currency:"USD",
    source:{id:"playbound", name:"PlayBound",environment:"test"},
    products:[{id:"multi_pass",name:"Multi Pass",capacityUnit:"slot"}],
    plans:["two","four"].map(id => ({id,name:id,product:"multi_pass",interval:"month",intervalCount:1,capacity:2})),
    rows:dailyRows(history,dates[0],dates.at(-1)!),
    current:{complimentary:[],scheduledCancellations:0,scheduledCancellationAnnualizedMinor:0},warnings:[],
  };
  it("keeps snapshots, movements and cash flows distinct", () => {
    const report = financeReport(data,dates);
    expect(Object.fromEntries(report.metrics.map(m => [m.key,m.totals]))).toMatchObject({
      paying:[1,1], contracts:[1,2], mrr:[10,30], arr:[120,360], gross:[10,20], fees:[0.62,null], afterFees:[9.38,null],
      net:[10,18], tax:[1,1.8], disputes:[0,0.7], refunds:[0,2], new:[1,0],
    });
    expect(report.table[1].current).toEqual({ accounts:1, mrr:30, net:18 });
    const plan = financeReport(data,dates,"multi_pass","four");
    expect(plan.metrics[0].totals).toEqual([0,1]);
    expect(plan.metrics[1].totals).toEqual([0,20]);
    expect(plan.metrics.some(m => m.key === "lost")).toBe(false);
    expect(() => financeReport({...data,coverage:null},dates)).toThrow("Incomplete");
  });
  it("requires a unique paid charge with an expanded matching USD transaction", () => {
    const charge = {id:"ch", payment_intent:"pi", status:"succeeded" as const, captured:true,
      currency:"usd",amount_captured:1100,balance_transaction:{currency:"usd",amount:1100,fee:62} as Stripe.BalanceTransaction};
    const match = chargeFees([charge]);
    expect(match("ch",1100)).toBe(62);
    expect(match("pi",1100)).toBe(62);
    expect(match("pi",1000)).toBeNull();
    expect(chargeFees([charge,{...charge,id:"second"}])("pi",1100)).toBeNull();
    expect(chargeFees([{...charge,balance_transaction:"pending"}])("pi",1100)).toBeNull();
    expect(chargeFees([{...charge,currency:"cad"}])("pi",1100)).toBeNull();
  });
  it.each(periods)("aligns %i complete days including leap years", days => {
    const range = billingDates(days, "2024-03-01");
    expect(range).toHaveLength(days * 2);
    expect(range.at(-1)).toBe("2024-02-29");
    expect(periodFor(String(days))).toBe(days);
  });
  it("distinguishes missing data from zero and uses percentage points for shares", () => {
    expect(changeLabel([0,4])).toBe("New");
    expect(changeLabel([null,0])).toBe("—");
    expect(changeLabel([5,3],true)).toBe("-2.0 pp");
    expect(formatValue(64,{unit:"minutes"})).toBe("1h 4m");
    expect(formatValue(-1.91,{unit:"usd"})).toBe("-$1.91");
  });
  it("omits private paths and query values", () => {
    expect(journeyPath("/games")).toBe("/games");
    expect(journeyPath("/messages/private?message=secret")).toBe("/messages");
    expect(journeyPath("https://playbound.club/games/morrowind/editions/openmw?token=a")).toBe("/games/morrowind/editions/openmw");
    expect(journeyPath("https://other.example/secret")).toBe("External link");
  });
});
