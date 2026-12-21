export const plans = [
  { seats: 4, cents: 500 },
  { seats: 8, cents: 900 },
  { seats: 12, cents: 1300 },
] as const;
export const planFor = (seats: unknown) => plans.find((p) => p.seats === seats);
export const passName = "Multi Pass";
