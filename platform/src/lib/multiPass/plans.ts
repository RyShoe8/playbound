export const plans = [
  { seats: 4, cents: 500 },
  { seats: 8, cents: 900 },
  { seats: 12, cents: 1200 },
  { seats: 16, cents: 1500 },
] as const;
// Keep already-paid subscriptions and historical invoices on their original rate.
export const legacyPlan = { seats: 12, cents: 1300 } as const;
export const planFor = (seats: unknown) => plans.find((p) => p.seats === seats);
export const passName = "Multi Pass";
