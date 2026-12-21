import Stripe from "stripe";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { billingLive, billingTest } from "./availability";
import { plans } from "./registry";

export class PriceSyncError extends Error {}
type Period = "month" | "year";
const rows = plans.flatMap((p) =>
  (["month", "year"] as const).map((period) => ({
    period,
    machines: p.machines,
    cents: period === "month" ? p.monthly : p.yearly,
    key: p.machines + "_" + period.toUpperCase(),
  })),
);
type Catalog = { ids: Record<string, string>; portal?: string };
const catalogs = () =>
  mongoose.connection.collection<Catalog & { _id: string }>(
    "softwareStripeCatalogs",
  );
const mode = () => (billingLive() ? "live" : "test");
const catalogKey = () =>
  mode() + "-" + rows.map((r) => r.key + "-" + r.cents).join("-");
const envName = (key: string) => "STRIPE_SOFTWARE_" + key + "_PRICE_ID";
const manual = () => rows.some((r) => !!process.env[envName(r.key)]);
const configured = () =>
  Boolean(
    (billingLive() || billingTest()) && process.env.STRIPE_WEBHOOK_SECRET,
  );
const valid = (catalog: Catalog) =>
  rows.every((r) => /^price_[a-zA-Z0-9]+$/.test(catalog.ids[r.key] ?? "")) &&
  new Set(rows.map((r) => catalog.ids[r.key])).size === rows.length;

export async function softwareCatalog(): Promise<Catalog | null> {
  if (!configured()) return null;
  if (manual()) {
    const catalog = {
      ids: Object.fromEntries(
        rows.map((r) => [r.key, process.env[envName(r.key)] ?? ""]),
      ),
      portal: process.env.STRIPE_SOFTWARE_PORTAL_CONFIGURATION,
    };
    return valid(catalog) ? catalog : null;
  }
  await dbConnect();
  const catalog = await catalogs().findOne({ _id: catalogKey() });
  return catalog && valid(catalog) && catalog.portal ? catalog : null;
}

export function canSyncSoftwarePrices() {
  return (
    configured() &&
    !manual() &&
    (billingLive()
      ? process.env.SELF_HOSTED_SALES !== "1"
      : process.env.SELF_HOSTED_SALES === "0")
  );
}

export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !(billingLive() || billingTest()))
    throw Error("Software billing unavailable");
  return new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 });
}
export function verifiedPrice(
  price: Stripe.Price,
  machines: number,
  period: Period,
) {
  const plan = plans.find((p) => p.machines === machines);
  return (
    !!plan &&
    price.active &&
    price.livemode === billingLive() &&
    price.currency === "usd" &&
    price.unit_amount === (period === "month" ? plan.monthly : plan.yearly) &&
    price.recurring?.interval === period &&
    price.recurring.interval_count === 1 &&
    price.recurring.usage_type === "licensed" &&
    !price.transform_quantity
  );
}

// Only the administrator can invoke this. Publish all six IDs together, after
// Stripe has verified every amount, interval and product. Never edit Arena.
export async function syncSoftwarePrices() {
  if (!canSyncSoftwarePrices())
    throw Error("Pause software sales before syncing prices.");
  await dbConnect();
  const api = stripe();
  const _id = catalogKey();
  const current = await catalogs().findOne({ _id });
  const ids: Record<string, string> = {};
  const products: { product: string; prices: string[] }[] = [];
  let created = 0;
  for (const { machines } of plans) {
    const productId = "playbound_machine_license_" + machines;
    const product = await api.products.retrieve(productId).catch((error) => {
      if (error?.code !== "resource_missing" || error?.statusCode !== 404)
        throw error;
      return api.products.create(
        {
          id: productId,
          name:
            "PlayBound Forge · " +
            machines +
            (machines === 1 ? " machine" : " machines"),
          metadata: {
            playbound_product: "playbound_machine_license",
            machines: String(machines),
          },
        },
        { idempotencyKey: "pb-" + productId },
      );
    });
    if (
      product.deleted ||
      !product.active ||
      product.id !== productId ||
      product.livemode !== billingLive() ||
      product.metadata.playbound_product !== "playbound_machine_license" ||
      product.metadata.machines !== String(machines)
    )
      throw new PriceSyncError("Unexpected Stripe product");
    const prices: string[] = [];
    for (const row of rows.filter((r) => r.machines === machines)) {
      const lookup = productId + "_" + row.period + "_" + row.cents;
      const existing = await api.prices.list({
        lookup_keys: [lookup],
        limit: 2,
      });
      if (existing.data.length > 1)
        throw new PriceSyncError("Duplicate Stripe price");
      let price = existing.data[0];
      if (!price) {
        price = await api.prices.create(
          {
            product: productId,
            currency: "usd",
            unit_amount: row.cents,
            recurring: { interval: row.period },
            lookup_key: lookup,
          },
          { idempotencyKey: "pb-" + lookup },
        );
        created++;
      }
      if (
        price.product !== productId ||
        price.lookup_key !== lookup ||
        !verifiedPrice(price, machines, row.period)
      )
        throw new PriceSyncError("Unexpected Stripe price");
      ids[row.key] = price.id;
      prices.push(price.id);
    }
    products.push({ product: productId, prices });
  }
  if (!valid({ ids })) throw new PriceSyncError("Incomplete Stripe price list");
  const settings: Stripe.BillingPortal.ConfigurationCreateParams = {
    metadata: { playbound_product: "playbound_machine_license" },
    business_profile: { headline: "Manage your PlayBound machine license" },
    features: {
      payment_method_update: { enabled: true },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "always_invoice",
        products,
      },
    },
  };
  if (current?.portal) {
    const saved = await api.billingPortal.configurations.retrieve(
      current.portal,
    );
    if (
      saved.is_default ||
      !saved.active ||
      saved.livemode !== billingLive() ||
      saved.metadata?.playbound_product !== "playbound_machine_license"
    )
      throw new PriceSyncError("Portal ownership mismatch");
  }
  let portal = current?.portal
    ? await api.billingPortal.configurations.update(current.portal, settings)
    : await api.billingPortal.configurations.create(settings, {
        idempotencyKey: "pb-portal-" + _id,
      });
  // Stripe may designate the first configuration in an account as default.
  // Only neutralize our own newly created configuration. An idempotent retry
  // can replay the initial response even after the default was cleaned up.
  if (
    !current?.portal &&
    portal.is_default &&
    portal.active &&
    portal.livemode === billingLive() &&
    portal.metadata?.playbound_product === "playbound_machine_license"
  ) {
    const first = await api.billingPortal.configurations.retrieve(portal.id);
    if (
      first.is_default &&
      first.livemode === billingLive() &&
      first.metadata?.playbound_product === "playbound_machine_license" &&
      first.business_profile.headline === settings.business_profile?.headline
    ) {
      const neutral = await api.billingPortal.configurations.update(first.id, {
        metadata: { playbound_product: "" },
        business_profile: { headline: "" },
        features: {
          subscription_update: { enabled: false, products: "" },
          invoice_history: { enabled: true },
          payment_method_update: { enabled: true },
        },
      });
      if (neutral.features.subscription_update.enabled)
        throw new PriceSyncError("Default portal still allows plan changes");
    }
    portal = await api.billingPortal.configurations.create(settings, {
      idempotencyKey: "pb-separate-portal-" + _id,
    });
  }
  if (
    !portal.active ||
    portal.livemode !== billingLive() ||
    portal.is_default ||
    portal.metadata?.playbound_product !== "playbound_machine_license"
  )
    throw new PriceSyncError(
      portal.is_default
        ? "Stripe returned a default portal"
        : "Unexpected Stripe portal",
    );
  await catalogs().updateOne(
    { _id },
    { $set: { ids, portal: portal.id } },
    { upsert: true },
  );
  return { synced: rows.length, created };
}
