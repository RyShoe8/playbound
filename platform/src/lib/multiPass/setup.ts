import { stripe, validPrice, legacyPrice } from "./billing";
import { legacyPlan, plans } from "./plans";
import { config } from "./store";

const productId = "playbound_multi_pass";
const lookup = (seats: number) => productId + "_usd_month_" + seats + (seats === legacyPlan.seats ? "_v2" : "_v1");
export function billingMode() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (key?.startsWith("sk_live_")) return "live";
  if (key?.startsWith("sk_test_") && process.env.VERCEL_ENV !== "production")
    return "test";
  return "unavailable";
}

// Admin-only. No checkout, subscriptions, enrollment or hosting settings change.
// Stable product ID and lookup keys make retries safe after a partial setup.
export async function preparePrices(
  current: Awaited<ReturnType<typeof config>>,
) {
  if (billingMode() === "unavailable") throw Error("Stripe unavailable");
  const api = stripe();
  const prices = await Promise.all(current.plans.map(async (p) => {
    if (!p.price) return undefined;
    const saved = await api.prices.retrieve(p.price);
    if (legacyPrice(saved, p.seats)) return undefined;
    if (!saved.active || !validPrice(saved, p.seats)) throw Error("Invalid price");
    return saved.id;
  }));
  const missing = current.plans.filter((_, i) => !prices[i]);
  if (missing.length) {
    const found = await api.prices.list({
      lookup_keys: missing.map((p) => lookup(p.seats)),
      limit: 100,
    });
    for (const [i, p] of current.plans.entries()) {
      if (prices[i]) continue;
      const match = found.data.find((row) => row.lookup_key === lookup(p.seats));
      if (!match) continue;
      if (match.product !== productId || !match.active || !validPrice(match, p.seats))
        throw Error("Invalid price");
      prices[i] = match.id;
    }
  }
  if (prices.some((id) => !id)) {
    const product = await api.products.retrieve(productId).catch(async (e) => {
      if (e.code !== "resource_missing") throw e;
      return api.products.create(
        {
          id: productId,
          name: "PlayBound Multi Pass",
          metadata: { product: productId },
        },
        { idempotencyKey: productId + "_product_v1" },
      );
    });
    if (!product.active || product.metadata.product !== productId)
      throw Error("Product mismatch");
    for (const [i, p] of plans.entries()) {
      if (prices[i]) continue;
      const key = lookup(p.seats);
      const price = await api.prices.create(
        {
          product: productId,
          lookup_key: key,
          nickname: "Multi Pass +" + p.seats,
          currency: "usd",
          unit_amount: p.cents,
          recurring: { interval: "month" },
          metadata: { product: productId, seats: String(p.seats) },
        },
        { idempotencyKey: key },
      );
      if (!price.active || !validPrice(price, p.seats))
        throw Error("Invalid price");
      prices[i] = price.id;
    }
  }
  if (new Set(prices).size !== plans.length) throw Error("Duplicate price");
  return prices.map((price, i) => {
    if (
      !price ||
      (current.retired?.has(price) &&
        current.retired.get(price) !== plans[i].seats)
    )
      throw Error("Tier mismatch");
    return price;
  });
}

export async function readiness(origin: string) {
  const cfg = await config();
  const mode = billingMode();
  const api = mode === "unavailable" ? null : stripe();
  const checks = await Promise.all(
    cfg.plans.map(async (p) => {
      const price =
        api && p.price
          ? await api.prices.retrieve(p.price).catch(() => null)
          : null;
      return {
        name: "+" + p.seats + " slots · $" + p.cents / 100 + "/month",
        ok: !!price?.active && validPrice(price, p.seats),
      };
    }),
  );
  const hooks = await api?.webhookEndpoints
    .list({ limit: 100 })
    .catch(() => null);
  const location = new URL("/api/hosting/stripe-webhook", origin).href;
  const events = [
    "checkout.session.completed",
    "checkout.session.expired",
    "customer.subscription.created",
    "invoice.paid",
    "invoice.payment_failed",
    "customer.subscription.updated",
    "customer.subscription.deleted",
  ];
  const hook = hooks?.data.some(
    (h) =>
      h.url === location &&
      h.status === "enabled" &&
      events.every((e) => h.enabled_events.some((s) => s === "*" || s === e)),
  );
  const portalId = process.env.STRIPE_MULTI_PASS_PORTAL_CONFIG;
  const portal = api
    ? await (
        portalId
          ? api.billingPortal.configurations.retrieve(portalId)
          : api.billingPortal.configurations
              .list({ is_default: true, limit: 1 })
              .then((r) => r.data[0])
      ).catch(() => null)
    : null;
  return [
    {
      name: "PlayBound Stripe account · " + mode,
      ok: mode !== "unavailable" && !!hooks,
    },
    ...checks,
    {
      name: "Existing webhook on this domain and signing secret configured",
      ok: !!hook && !!process.env.STRIPE_WEBHOOK_SECRET,
    },
    {
      name: "Billing portal for invoices and payment methods",
      ok:
        !!portal?.active &&
        portal.features.invoice_history.enabled &&
        portal.features.payment_method_update.enabled,
    },
    { name: "Reconciliation secret configured", ok: !!process.env.CRON_SECRET },
    {
      name: "Private game bucket configured",
      ok: !!process.env.MULTI_PASS_BUCKET,
    },
    {
      name: "Deployment allows enrollment",
      ok: process.env.MULTI_PASS_ENROLLMENT === "1",
    },
  ];
}
