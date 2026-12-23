import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import dbConnect from "@/lib/db";
import { Activity, Passes, config } from "./store";
import { legacyPlan, planFor } from "./plans";

const product = "playbound_multi_pass";
const ref = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : value?.id;
const live = () =>
  process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_") === true;
export const stripe = () =>
  new Stripe(process.env.STRIPE_SECRET_KEY!, {
    timeout: 6500,
    maxNetworkRetries: 1,
  });
const second = 1000;
export function validPrice(p: Stripe.Price, seats: number) {
  return matchesPrice(p, planFor(seats)?.cents);
}

export function legacyPrice(p: Stripe.Price, seats: number) {
  return seats === legacyPlan.seats && matchesPrice(p, legacyPlan.cents);
}

function matchesPrice(p: Stripe.Price, cents?: number) {
  return (
    !!cents &&
    p.unit_amount === cents &&
    p.currency === "usd" &&
    p.livemode === live() &&
    p.recurring?.interval === "month" &&
    p.recurring.interval_count === 1 &&
    p.recurring.usage_type === "licensed" &&
    p.billing_scheme === "per_unit" &&
    !p.transform_quantity
  );
}
async function locked<T>(owner: string, fn: (lock: string) => Promise<T>) {
  await dbConnect();
  const lock = randomUUID();
  const result = await Passes.updateOne(
    {
      _id: owner,
      $or: [{ lockUntil: null }, { lockUntil: { $lte: new Date() } }],
    },
    { $set: { lock, lockUntil: new Date(Date.now() + 120000) } },
    { upsert: true },
  ).catch((e) => {
    if (e.code === 11000) throw Error("Busy");
    throw e;
  });
  if (!result.matchedCount && !result.upsertedCount) throw Error("Busy");
  try {
    return await fn(lock);
  } finally {
    await Passes.updateOne(
      { _id: owner, lock },
      { $unset: { lock: 1, lockUntil: 1 } },
    );
  }
}
export async function record(
  owner: string,
  action: string,
  detail: string,
  actor = owner,
  id: string = randomUUID(),
) {
  await Activity.updateOne(
    { _id: id },
    { $setOnInsert: { userId: owner, actor, action, detail, at: new Date() } },
    { upsert: true },
  );
}

// Only Stripe's current state can grant benefits. Replay never applies old event data.
async function refresh(owner: string, lock: string, id: string, api: Stripe) {
  const row = await Passes.findOne({ _id: owner, lock }).orFail();
  const sub = await api.subscriptions.retrieve(id, {
    expand: ["latest_invoice", "schedule"],
  });
  const customer = ref(sub.customer);
  if (
    !row.attempt ||
    sub.metadata.intent !== row.attempt ||
    sub.metadata.owner !== owner ||
    sub.metadata.product !== product ||
    sub.livemode !== live() ||
    !customer ||
    (row.customer && row.customer !== customer) ||
    (row.subscriptionId && row.subscriptionId !== id)
  )
    throw Error("Mismatch");
  const cfg = await config();
  const item = sub.items.data[0];
  const tier = (price: string) =>
    cfg.plans.find((p) => p.price === price)?.seats ?? cfg.retired?.get(price);
  const seats = item && tier(item.price.id);
  const ended = ["canceled", "incomplete_expired"].includes(sub.status);
  const valid =
    !!seats &&
    sub.items.data.length === 1 &&
    item.quantity === 1 &&
    (validPrice(item.price, seats) || legacyPrice(item.price, seats));
  const invoice =
    typeof sub.latest_invoice === "object" ? sub.latest_invoice : null;
  const paid = invoice?.status === "paid";
  const grace =
    sub.status === "past_due" && !!row.startedAt && !!row.periodEnd
      ? (row.graceUntil ??
        new Date(row.periodEnd.getTime() + cfg.graceDays * 86400000))
      : null;
  const schedule = typeof sub.schedule === "object" ? sub.schedule : null;
  const next = schedule?.phases.find(
    (p) => p.start_date === item?.current_period_end,
  );
  const nextPrice = ref(next?.items[0]?.price);
  // A pending upgrade has not replaced the paid subscription item yet.
  // Keep only the already paid seats through their original expiration.
  const pending =
    !!sub.pending_update &&
    !paid &&
    sub.status === "active" &&
    valid &&
    row.status === "active" &&
    row.price === item.price.id &&
    row.seats === seats &&
    !!row.periodEnd;
  const status = pending
    ? "active"
    : ended
      ? "canceled"
      : !valid
        ? "invalid"
        : sub.status === "active" && !paid
          ? "unpaid"
          : sub.status;
  // Stripe may advance the period on an open renewal invoice before
  // delivering past_due. Anchor grace and seats to the last paid invoice.
  const preservePaid =
    valid &&
    !ended &&
    !!row.startedAt &&
    (pending || !!grace || status === "unpaid");
  const now = new Date();
  const updated = await Passes.updateOne(
    { _id: owner, lock, attempt: row.attempt },
    {
      $set: {
        customer,
        status,
        syncedAt: now,
        cancelAtEnd: sub.cancel_at_period_end || !!sub.cancel_at,
        graceUntil: grace,
        pendingUpgrade: !!pending,
        nextSeats: nextPrice ? (tier(nextPrice) ?? null) : null,
        seats: valid && !ended ? (preservePaid ? row.seats : seats) : 0,
        price: preservePaid ? row.price : item?.price.id,
        periodEnd: preservePaid
          ? row.periodEnd
          : item
            ? new Date(item.current_period_end * second)
            : null,
        ...(status === "active" && !row.startedAt ? { startedAt: now } : {}),
        ...(ended ? { endedAt: now } : { subscriptionId: id }),
      },
      $unset: {
        pendingUntil: 1,
        checkoutId: 1,
        ...(ended ? { subscriptionId: 1, attempt: 1 } : {}),
      },
    },
  );
  if (!updated.matchedCount) throw Error("Changed");
  return sub;
}

async function reconcile(owner: string, lock: string, api: Stripe) {
  const row = await Passes.findOne({ _id: owner, lock }).orFail();
  if (row.subscriptionId) return refresh(owner, lock, row.subscriptionId, api);
  if (!row.checkoutId) return;
  const session = await api.checkout.sessions.retrieve(row.checkoutId);
  if (
    session.metadata?.intent !== row.attempt ||
    session.metadata?.owner !== owner
  )
    throw Error("Mismatch");
  const id = ref(session.subscription);
  if (id) return refresh(owner, lock, id, api);
  if (session.status === "expired")
    await Passes.updateOne(
      { _id: owner, lock },
      { $unset: { checkoutId: 1, attempt: 1, pendingUntil: 1 } },
    );
  else
    await Passes.updateOne(
      { _id: owner, lock },
      { $set: { syncedAt: new Date() } },
    );
}

export async function manage(
  owner: string,
  action: string,
  seats: number,
  origin: string,
) {
  return locked(owner, async (lock) => {
    const api = stripe();
    const url = origin + "/multi-pass";
    const cfg = await config();
    const plan = cfg.plans.find((p) => p.seats === seats);
    const row = await Passes.findOne({ _id: owner, lock }).orFail();
    if (action === "portal" && row.customer) {
      const session = await api.billingPortal.sessions.create({
        customer: row.customer,
        return_url: url + "?billing=return",
        configuration: process.env.STRIPE_MULTI_PASS_PORTAL_CONFIG,
      });
      return { url: session.url };
    }
    if (action === "sync") {
      await reconcile(owner, lock, api);
      return { ok: true };
    }
    // Keeping an existing price is safe even when sales have paused.
    const keepPlan =
      action === "change" && row.seats === seats && !!row.nextSeats;
    if (action === "checkout" || (action === "change" && !keepPlan)) {
      if (!plan?.available) throw Error("Unavailable");
      const price = await api.prices.retrieve(plan.price);
      if (!price.active || !validPrice(price, seats)) throw Error("Price");
      if (action === "checkout") {
        if (row.subscriptionId) throw Error("Already subscribed");
        if (row.checkoutId) {
          const old = await api.checkout.sessions.retrieve(row.checkoutId);
          if (
            old.status === "open" &&
            old.url &&
            old.metadata?.seats === String(seats) && old.metadata.price === plan.price
          )
            return { url: old.url };
          if (old.status === "complete") {
            await reconcile(owner, lock, api);
            return { ok: true };
          }
          if (old.status === "open") await api.checkout.sessions.expire(old.id);
        } else if (row.pendingUntil && row.pendingUntil > new Date())
          throw Error("Checkout pending");
        const intent = randomUUID();
        const metadata = { owner, product, intent, seats: String(seats), price: plan.price };
        const expires = Math.floor(Date.now() / 1000) + 2100;
        await Passes.updateOne(
          { _id: owner, lock },
          {
            $set: { attempt: intent, pendingUntil: new Date(expires * 1000) },
            $unset: { checkoutId: 1, startedAt: 1, endedAt: 1 },
          },
        );
        const checkout = await api.checkout.sessions.create(
          {
            mode: "subscription",
            customer: row.customer || undefined,
            client_reference_id: owner,
            metadata,
            subscription_data: { metadata },
            expires_at: expires,
            success_url: url + "?checkout=success",
            cancel_url: url + "?checkout=canceled#pass",
            line_items: [{ price: plan.price, quantity: 1 }],
          },
          { idempotencyKey: intent },
        );
        await Passes.updateOne(
          { _id: owner, lock },
          { $set: { checkoutId: checkout.id } },
        );
        await record(owner, action, String(seats));
        return { url: checkout.url };
      }
    }
    if (!row.subscriptionId) throw Error("Missing");
    const sub = await refresh(owner, lock, row.subscriptionId, api);
    const current = await Passes.findOne({ _id: owner, lock }).orFail();
    if (!current.subscriptionId) throw Error("Ended");
    const item = sub.items.data[0];
    const schedule = ref(sub.schedule);
    if (
      action === "change" &&
      (!plan ||
        current.status !== "active" ||
        current.cancelAtEnd ||
        sub.pending_update ||
        (current.seats === seats && !schedule) ||
        (keepPlan && (current.seats !== seats || !current.nextSeats)) ||
        current.nextSeats === seats)
    )
      throw Error("Change unavailable");
    if (schedule && (action === "change" || action === "cancel"))
      await api.subscriptionSchedules.release(schedule);
    if (action === "change" && plan) {
      if (seats > current.seats!) {
        await api.subscriptions.update(sub.id, {
          items: [{ id: item.id, price: plan.price, quantity: 1 }],
          payment_behavior: "pending_if_incomplete",
          proration_behavior: "always_invoice",
        });
      } else if (seats < current.seats!) {
        const sch = await api.subscriptionSchedules.create({
          from_subscription: sub.id,
        });
        await api.subscriptionSchedules.update(sch.id, {
          end_behavior: "release",
          phases: [
            {
              start_date: sch.phases[0].start_date,
              end_date: item.current_period_end,
              items: [{ price: item.price.id, quantity: 1 }],
            },
            {
              start_date: item.current_period_end,
              items: [{ price: plan.price, quantity: 1 }],
              duration: { interval: "month", interval_count: 1 },
              proration_behavior: "none",
            },
          ],
        });
      }
    } else if (action === "cancel" || action === "reactivate") {
      await api.subscriptions.update(sub.id, {
        cancel_at_period_end: action === "cancel",
      });
    } else throw Error("Unknown action");
    const latest = await refresh(owner, lock, sub.id, api);
    await record(owner, action, String(seats));
    const invoice = latest.latest_invoice;
    return {
      ok: true,
      url:
        latest.pending_update && typeof invoice === "object"
          ? invoice?.hosted_invoice_url
          : undefined,
    };
  });
}
export async function processMultiPassEvent(event: Stripe.Event) {
  const obj = event.data.object as {
    object: string;
    id?: string;
    metadata?: Stripe.Metadata;
    parent?: Stripe.Invoice.Parent | null;
  };
  const meta =
    obj.object === "invoice"
      ? obj.parent?.subscription_details?.metadata
      : obj.metadata;
  if (meta?.product !== product) return false;
  const { owner, intent } = meta;
  if (!/^[a-f\d]{24}$/i.test(owner) || !intent || event.livemode !== live())
    throw Error("Invalid pass event");
  await dbConnect();
  if (await Activity.exists({ _id: event.id })) return true;
  await locked(owner, async (lock) => {
    const row = await Passes.findOne({ _id: owner, lock, attempt: intent });
    if (!row) return;
    if (obj.object === "subscription" && obj.id)
      await refresh(owner, lock, obj.id, stripe());
    else await reconcile(owner, lock, stripe());
    await record(owner, event.type, "Stripe", "stripe", event.id);
  });
  return true;
}
export async function reconcilePasses() {
  await dbConnect();
  const rows = await Passes.find({
    $or: [
      { subscriptionId: { $type: "string" } },
      { checkoutId: { $type: "string" } },
    ],
  })
    .sort({ syncedAt: 1 })
    .limit(20)
    .lean();
  let failed = 0;
  for (let i = 0; i < rows.length; i += 5)
    await Promise.all(
      rows.slice(i, i + 5).map(async (r) => {
        try {
          await locked(r._id, (l) => reconcile(r._id, l, stripe()));
        } catch {
          failed++;
          await Passes.updateOne(
            { _id: r._id },
            { $set: { syncedAt: new Date() } },
          );
        }
      }),
    );
  return { checked: rows.length, failed };
}
