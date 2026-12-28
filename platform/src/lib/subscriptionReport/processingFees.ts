import type Stripe from "stripe";

type Charge = Pick<Stripe.Charge, "status" | "captured" | "currency" | "payment_intent" | "id" | "amount_captured" | "balance_transaction">;

// Match the full paid amount including taxes. A split allocation, an
// ambiguous payment, or a pending balance transaction cannot yield a fee.
export function chargeFees(charges: Charge[]) {
  const matches = new Map<string, Charge | null>();
  for (const charge of charges) {
    if (charge.status !== "succeeded" || !charge.captured) continue;
    const intent = charge.payment_intent;
    for (const key of [charge.id, typeof intent === "string" ? intent : intent?.id]) {
      if (key) matches.set(key, matches.has(key) ? null : charge);
    }
  }
  return (key: string, amount: number) => {
    const charge = matches.get(key);
    const tx = charge?.balance_transaction;
    if (!charge || charge.currency !== "usd" || charge.amount_captured !== amount ||
      !tx || typeof tx === "string" || tx.currency !== "usd" || tx.amount !== amount || !Number.isSafeInteger(tx.fee)) return null;
    return tx.fee;
  };
}
