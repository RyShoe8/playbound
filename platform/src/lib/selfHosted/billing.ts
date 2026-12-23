import type Stripe from "stripe";
import {
  billingLive,
  billingTest,
  managementEnabled,
  forgeEnrollment,
  orbitEnrollment,
} from "./availability";
import { randomUUID } from "node:crypto";
import dbConnect from "@/lib/db";
import { Accounts, plans, pauseMachineJobs } from "./registry";

import { stripe, softwareCatalog, verifiedPrice } from "./stripePrices";

type Period = "month" | "year";
const product = "playbound_machine_license";
export { verifiedPrice } from "./stripePrices";
// Keep the private rollout invisible to Arena customers without a machine license.
export async function machineAccess(owner: string) {
  const hidden = { machinePilot: false, softwareBilling: false };
  if (!managementEnabled()) return hidden;
  try {
    await dbConnect();
    const existing = await Accounts.findOne({ owner })
      .select("active billingKey billingLive paidUntil")
      .lean();
    const machinePilot =
      !!existing?.active &&
      (existing.billingKey === undefined ||
        (!!existing.paidUntil &&
          existing.paidUntil > new Date() &&
          !!existing.billingLive ===
            (process.env.VERCEL_ENV === "production")));
    const softwareBilling =
      existing?.billingKey && !!existing.billingLive === billingLive()
        ? await softwareBillingEnabled()
        : !existing && (await softwareCheckoutEnabled());
    return { machinePilot, softwareBilling };
  } catch (error) {
    console.warn(
      "[forge] Machine access unavailable",
      error instanceof Error ? error.name : "unknown",
    );
    return hidden;
  }
}
export async function softwareCheckoutEnabled() {
  return (
    (forgeEnrollment() || orbitEnrollment()) &&
    (billingTest()
      ? process.env.SELF_HOSTED_SALES !== "0"
      : process.env.SELF_HOSTED_SALES === "1") &&
    (await softwareBillingEnabled())
  );
}
export async function softwareBillingEnabled() {
  return !!(await softwareCatalog());
}

export async function softwareCheckout(
  owner: string,
  machines: number,
  period: Period,
  origin: string,
  choice?: "forge" | "orbit",
) {
  const licenseProduct = choice ?? (forgeEnrollment() !== orbitEnrollment() ? (forgeEnrollment() ? "forge" : "orbit") : undefined);
  if (!licenseProduct || !(licenseProduct === "forge" ? forgeEnrollment() : orbitEnrollment()))
    throw Error("Choose an available hosting product");
  if (!(await softwareCheckoutEnabled())) throw Error("Unavailable");
  const api = stripe();
  const price = (await softwareCatalog())?.ids[
    machines + "_" + period.toUpperCase()
  ];
  if (
    !price ||
    !verifiedPrice(await api.prices.retrieve(price), machines, period)
  )
    throw Error("Price mismatch");
  await dbConnect();
  // One checkout intent per owner, even across windows and multiple devices.
  // Keep the intent on an uncertain response. Stripe retries reuse the same key.
  const key = randomUUID();
  // A terminal subscription may be replaced without erasing paired machines.
  await Accounts.updateOne(
    {
      owner,
      billingState: "canceled",
      active: false,
      [`machines.${machines}`]: { $exists: false },
      machines: { $not: { $elemMatch: { cloud: licenseProduct === "forge" ? { $ne: null } : null } } },
    },
    {
      $set: {
        billingState: "pending",
        billingPrice: price,
        billingInterval: period,
        billingLive: billingLive(),
        licenseProduct,
        billingKey: key,
        billingRevision: 0,
        limit: machines,
      },
      $unset: {
        billingRequestedLimit: 1,
        billingRequestedPrice: 1,
        billingCheckout: 1,
        billingCustomer: 1,
        billingSubscription: 1,
        billingCancel: 1,
        paidUntil: 1,
      },
    },
  );
  const account = await Accounts.findOneAndUpdate(
    { owner },
    {
      $setOnInsert: {
        owner,
        active: false,
        limit: machines,
        billingPrice: price,
        billingInterval: period,
        billingLive: billingLive(),
        licenseProduct,
        billingKey: key,
        billingRevision: 0,
        billingState: "pending",
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();
  if (
    !account ||
    !!account.billingLive !== billingLive() ||
    !account.billingKey ||
    account.active ||
    account.billingSubscription ||
    account.billingState !== "pending" ||
    (account.licenseProduct && account.licenseProduct !== licenseProduct) ||
    account.billingPrice !== price
  )
    throw Error("Existing entitlement or checkout");
  const metadata = { product, owner, intent: account.billingKey, licenseProduct };
  const session = account.billingCheckout
    ? await api.checkout.sessions.retrieve(account.billingCheckout)
    : await api.checkout.sessions.create(
        {
          mode: "subscription",
          payment_method_types: ["card"],
          line_items: [{ price, quantity: 1 }],
          client_reference_id: owner,
          metadata,
          subscription_data: { metadata },
          success_url: origin + "/hosting/servers?software=return",
          cancel_url: origin + "/hosting/servers?software=cancel",
        },
        { idempotencyKey: "software-" + account.billingKey },
      );
  if (
    session.livemode !== billingLive() ||
    session.metadata?.intent !== account.billingKey ||
    session.metadata?.owner !== owner
  )
    throw Error("Session mismatch");
  if (session.status === "expired") {
    await discardPending(owner, account.billingKey);
    throw Error("Expired");
  }
  if (
    session.status !== "open" ||
    !session.url ||
    new URL(session.url).origin !== "https://checkout.stripe.com"
  )
    throw Error("Unavailable");
  const saved = await Accounts.updateOne(
    { owner, billingKey: account.billingKey, billingState: "pending" },
    { $set: { billingCheckout: session.id } },
  );
  if (!saved.matchedCount) throw Error("Checkout already changed");
  return { url: session.url };
}
async function discardPending(owner: string, key: string) {
  await Accounts.updateOne(
    {
      owner,
      billingKey: key,
      billingState: "pending",
      active: false,
      billingSubscription: { $exists: false },
    },
    { $set: { billingState: "canceled" } },
  );
}
const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : value?.id;
export async function syncSoftware(owner: string, key: string, id: string) {
  await dbConnect();
  const filter = { owner, billingKey: key };
  // Refetch on an optimistic-write collision. Delivery order and webhook
  // timestamps alone cannot tell us which payment state is current.
  for (let attempt = 0; attempt < 4; attempt++) {
    const account = await Accounts.findOne(filter).lean();
    if (!account || account.billingState === "canceled") return;
    if (account.billingSubscription && account.billingSubscription !== id)
      throw Error("Subscription mismatch");
    const sub = await stripe().subscriptions.retrieve(id, {
      expand: ["latest_invoice"],
    });
    if (
      sub.livemode !== billingLive() ||
      sub.id !== id ||
      sub.metadata.product !== product ||
      sub.metadata.intent !== key ||
      sub.metadata.owner !== owner
    )
      throw Error("Owner mismatch");
    const customer = idOf(sub.customer);
    if (
      !customer ||
      (account.billingCustomer && account.billingCustomer !== customer)
    )
      throw Error("Customer mismatch");
    const item = sub.items.data[0];
    const prices = account.billingRequestedPrice
      ? await softwareCatalog()
      : null;
    const target =
      item && account.billingRequestedPrice === item.price.id
        ? plans
            .flatMap((p) =>
              (["month", "year"] as const).map((period) => ({
                period,
                machines: p.machines,
              })),
            )
            .find(
              (t) =>
                t.machines === account.billingRequestedLimit &&
                prices?.ids[t.machines + "_" + t.period.toUpperCase()] ===
                  item.price.id &&
                verifiedPrice(item.price, t.machines, t.period),
            )
        : undefined;
    const valid =
      sub.items.data.length === 1 &&
      !sub.items.has_more &&
      item?.quantity === 1 &&
      (item.price.id === account.billingPrice || !!target);
    const invoice = sub.latest_invoice;
    const refunded =
      !!invoice &&
      typeof invoice !== "string" &&
      !!invoice.id &&
      account.billingRefunds?.includes(invoice.id);
    const paid =
      !refunded &&
      valid &&
      sub.status === "active" &&
      !sub.pause_collection &&
      invoice &&
      typeof invoice !== "string" &&
      invoice.status === "paid" &&
      (invoice.amount_paid > 0 ||
        (invoice.id &&
          ((target && account.active) ||
            account.billingCreditInvoice === invoice.id) &&
          invoice.amount_due === 0 &&
          invoice.billing_reason === "subscription_update"));
    const terminal = ["canceled", "incomplete_expired"].includes(sub.status);
    const until = paid
      ? new Date(item.current_period_end * 1000)
      : account.paidUntil;
    const active = !!paid && !!until && +until > Date.now();
    const changed = await Accounts.updateOne(
      { ...filter, billingRevision: account.billingRevision },
      {
        $inc: { billingRevision: 1 },
        $set: {
          active,
          ...(target && active
            ? {
                limit: target.machines,
                billingInterval: target.period,
                billingPrice: item.price.id,
                billingCreditInvoice:
                  typeof invoice === "object" &&
                  invoice &&
                  invoice.amount_due === 0
                    ? invoice.id
                    : null,
              }
            : {}),
          billingCustomer: customer,
          billingSubscription: id,
          billingCancel: sub.cancel_at_period_end,
          billingState: terminal
            ? "canceled"
            : refunded
              ? "refunded"
              : !valid
                ? "price_mismatch"
                : active
                  ? "active"
                  : sub.status === "active"
                    ? "unpaid"
                    : sub.status,
          ...(until ? { paidUntil: until } : {}),
        },
        ...(!active
          ? { $unset: { pending: 1, pendingUntil: 1 } }
          : target
            ? { $unset: { billingRequestedPrice: 1, billingRequestedLimit: 1 } }
            : {}),
      },
    );
    if (changed.matchedCount) {
      if (!active) await pauseMachineJobs(owner);
      return;
    }
  }
  throw Error("License update in progress");
}

// Called only after raw-body signature verification. Ignore the sales flag
// here so cancellation and payment failures still work after closing sales.
export async function processSoftwareEvent(event: Stripe.Event) {
  if (event.type === "charge.refunded") {
    const charge = event.data.object;
    const customer = idOf(charge.customer),
      intent = idOf(charge.payment_intent);
    if (
      !charge.refunded ||
      !customer ||
      !intent ||
      event.livemode !== billingLive() ||
      !(billingTest() || billingLive())
    )
      return false;
    await dbConnect();
    const account = await Accounts.findOne({
      billingCustomer: customer,
      billingLive: event.livemode,
    }).lean();
    if (!account?.billingKey || !account.billingSubscription) return false;
    const payments = await stripe().invoicePayments.list({
      payment: { type: "payment_intent", payment_intent: intent },
      limit: 100,
    });
    const ids = payments.data
      .map((p) => idOf(p.invoice))
      .filter((v): v is string => !!v);
    if (!ids.length) return false;
    const sub = await stripe().subscriptions.retrieve(
      account.billingSubscription,
    );
    const latest = idOf(sub.latest_invoice);
    if (
      sub.metadata.intent !== account.billingKey ||
      !latest ||
      !ids.includes(latest)
    )
      return false;
    await Accounts.updateOne(
      { owner: account.owner, billingKey: account.billingKey },
      { $addToSet: { billingRefunds: latest }, $inc: { billingRevision: 1 } },
    );
    await syncSoftware(
      account.owner,
      account.billingKey,
      account.billingSubscription,
    );
    return true;
  }
  const obj = event.data.object as unknown as {
    id: string;
    metadata?: Stripe.Metadata;
    subscription?: string;
    parent?: {
      subscription_details?: {
        metadata?: Stripe.Metadata;
        subscription?: string;
      };
    };
  };
  const invoice = event.type.startsWith("invoice.");
  const meta = invoice
    ? obj.parent?.subscription_details?.metadata
    : obj.metadata;
  if (meta?.product !== product) return false;
  if (event.livemode !== billingLive() || !meta.owner || !meta.intent)
    throw Error("Invalid software event");
  if (event.type === "checkout.session.expired") {
    await dbConnect();
    await discardPending(meta.owner, meta.intent);
    return true;
  }
  const id = event.type.startsWith("customer.subscription.")
    ? obj.id
    : invoice
      ? idOf(obj.parent?.subscription_details?.subscription)
      : idOf(obj.subscription);
  if (id) await syncSoftware(meta.owner, meta.intent, id);
  return true;
}

export async function billingSummary(owner: string) {
  await dbConnect();
  const a = await Accounts.findOne({ owner })
    .select(
      "active limit licenseProduct billingKey billingSubscription billingState billingInterval billingCancel paidUntil machines.id billingRequestedPrice",
    )
    .lean();
  if (!a) return { state: "available" };
  return {
    state: a.billingKey ? a.billingState : "manual",
    licenseProduct: a.licenseProduct,
    machines: a.limit,
    period: a.billingInterval,
    renewalOff: !!a.billingCancel,
    until: a.paidUntil,
    subscribed: !!a.billingSubscription,
    changing: !!a.billingRequestedPrice,
    registered: a.machines.length,
  };
}

export async function changeRenewal(owner: string, cancel: boolean) {
  await dbConnect();
  const a = await Accounts.findOne({ owner, billingState: "active" }).lean();
  if (
    !a?.billingSubscription ||
    !a.billingKey ||
    !!a.billingLive !== billingLive()
  )
    throw Error("No subscription");
  await stripe().subscriptions.update(
    a.billingSubscription,
    { cancel_at_period_end: cancel },
    {
      idempotencyKey:
        "renewal-" + a.billingKey + "-" + a.billingRevision + "-" + cancel,
    },
  );
  await syncSoftware(owner, a.billingKey, a.billingSubscription);
  return billingSummary(owner);
}

export async function abandonCheckout(owner: string) {
  await dbConnect();
  const a = await Accounts.findOne({
    owner,
    billingState: "pending",
    active: false,
  }).lean();
  if (!a?.billingCheckout || !a.billingKey) throw Error("No session");
  const api = stripe();
  const current = await api.checkout.sessions.retrieve(a.billingCheckout);
  if (
    current.metadata?.intent !== a.billingKey ||
    current.metadata?.owner !== owner
  )
    throw Error("Wrong intent");
  const final =
    current.status === "open"
      ? await api.checkout.sessions.expire(current.id)
      : current;
  if (final.status !== "expired") throw Error("Session already completed");
  await discardPending(owner, a.billingKey);
  return billingSummary(owner);
}

// Deep links keep plan confirmation and payment details on Stripe. Never
// provision a second subscription or change seats on the browser return.
export async function softwarePortal(
  owner: string,
  origin: string,
  next?: { machines: number; period: Period },
) {
  const catalog = await softwareCatalog();
  if (!catalog || (next && !(await softwareCheckoutEnabled())))
    throw Error("Unavailable");
  await dbConnect();
  const a = await Accounts.findOne({ owner }).lean();
  if (
    !a?.billingCustomer ||
    !a.billingKey ||
    !a.billingSubscription ||
    a.billingState === "canceled"
  )
    throw Error("No subscription");
  const api = stripe();
  const sub = await api.subscriptions.retrieve(a.billingSubscription);
  const item = sub.items.data[0];
  if (
    sub.livemode !== billingLive() ||
    sub.id !== a.billingSubscription ||
    sub.metadata.owner !== owner ||
    sub.metadata.product !== product ||
    sub.metadata.intent !== a.billingKey ||
    idOf(sub.customer) !== a.billingCustomer ||
    sub.items.has_more ||
    sub.items.data.length !== 1 ||
    item.quantity !== 1
  )
    throw Error("Subscription mismatch");
  const url = new URL("/hosting/servers", origin).href;
  const done = { type: "redirect" as const, redirect: { return_url: url } };
  let flow: Stripe.BillingPortal.SessionCreateParams.FlowData = {
    type: "payment_method_update",
    after_completion: done,
  };
  if (next) {
    const price = catalog.ids[next.machines + "_" + next.period.toUpperCase()];
    if (
      !price ||
      (a.billingRequestedPrice && a.billingRequestedPrice !== price) ||
      price === a.billingPrice ||
      !a.active ||
      sub.status !== "active" ||
      sub.cancel_at_period_end ||
      sub.pending_update ||
      sub.schedule ||
      item.price.id !== a.billingPrice ||
      a.machines.length > next.machines ||
      !verifiedPrice(
        await api.prices.retrieve(price),
        next.machines,
        next.period,
      )
    )
      throw Error("Plan unavailable");
    const lock = await Accounts.updateOne(
      {
        owner,
        billingKey: a.billingKey,
        billingRevision: a.billingRevision,
        [`machines.${next.machines}`]: { $exists: false },
      },
      {
        $set: {
          billingRequestedPrice: price,
          billingRequestedLimit: next.machines,
        },
        $inc: { billingRevision: 1 },
      },
    );
    if (!lock.matchedCount) throw Error("Refresh your license");
    flow = {
      type: "subscription_update_confirm",
      after_completion: done,
      subscription_update_confirm: {
        subscription: sub.id,
        items: [{ id: item.id, price, quantity: 1 }],
      },
    };
  }
  const session = await api.billingPortal.sessions.create({
    customer: a.billingCustomer,
    configuration: catalog.portal || undefined,
    return_url: url,
    flow_data: flow,
  });
  if (
    session.livemode !== billingLive() ||
    new URL(session.url).origin !== "https://billing.stripe.com"
  )
    throw Error("Invalid billing link");
  return { url: session.url };
}

export async function refreshSoftware(owner: string, discard = false) {
  await dbConnect();
  const a = await Accounts.findOne({ owner }).lean();
  if (a?.billingKey && a.billingSubscription && a.billingState !== "canceled") {
    await syncSoftware(owner, a.billingKey, a.billingSubscription);
    if (discard && a.billingRequestedPrice) {
      const changed = await Accounts.updateOne(
        {
          owner,
          billingKey: a.billingKey,
          billingState: "active",
          billingPrice: a.billingPrice,
          billingRevision: (a.billingRevision ?? 0) + 1,
          billingRequestedPrice: a.billingRequestedPrice,
        },
        {
          $unset: { billingRequestedLimit: 1, billingRequestedPrice: 1 },
          $inc: { billingRevision: 1 },
        },
      );
      if (!changed.matchedCount) throw Error("Refresh your license");
    }
  }
  return billingSummary(owner);
}
