import {
  Schema,
  model,
  models,
  type Model,
  type InferSchemaType,
} from "mongoose";
import dbConnect from "@/lib/db";
import { planFor, plans } from "./plans";

const subscription = new Schema(
  {
    _id: { type: String, required: true }, // immutable PlayBound user ID
    customer: String,
    subscriptionId: { type: String, unique: true, sparse: true },
    checkoutId: String,
    attempt: String,
    pendingUntil: Date,
    lock: String,
    lockUntil: Date,
    status: { type: String, default: "none" },
    seats: Number,
    price: String,
    periodEnd: Date,
    graceUntil: Date,
    cancelAtEnd: Boolean,
    nextSeats: Number,
    pendingUpgrade: Boolean,
    syncedAt: Date,
    startedAt: Date,
    endedAt: Date,
    grantSeats: Number,
    grantUntil: Date,
  },
  { timestamps: true },
);
subscription.index({ status: 1, syncedAt: 1 });
subscription.index({ grantUntil: 1 });
const settings = new Schema({
  _id: String,
  enabled: { type: Boolean, default: false },
  graceDays: { type: Number, default: 3 },
  disabled: [Number],
  prices: { type: Map, of: String },
  retired: { type: Map, of: Number },
});
const activity = new Schema({
  _id: String,
  userId: String,
  actor: String,
  action: String,
  detail: String,
  at: { type: Date, default: Date.now },
});
activity.index({ userId: 1, at: -1 });
const rights = new Schema(
  {
    userId: { type: String, required: true },
    slug: { type: String, required: true },
    reference: { type: String, required: true },
  },
  { timestamps: true },
);
rights.index({ userId: 1, slug: 1 }, { unique: true });
type Pass = InferSchemaType<typeof subscription>;
function collection<S extends Schema>(
  name: string,
  schema: S,
): Model<InferSchemaType<S>> {
  return models[name] || model(name, schema);
}
export const Passes = collection("MultiPassSubscription", subscription);
export const Settings = collection("MultiPassSettings", settings);
export const Activity = collection("MultiPassActivity", activity);
export const Purchases = collection("MultiPassOwnership", rights);
export async function config() {
  await dbConnect();
  const row = await Settings.findById("site");
  const prices = plans.map(
    (p) =>
      row?.prices?.get(String(p.seats)) ||
      process.env["STRIPE_MULTI_PASS_" + p.seats + "_PRICE_ID"] ||
      "",
  );
  const enabled =
    process.env.MULTI_PASS_ENROLLMENT === "1" &&
    !!row?.enabled &&
    !!process.env.STRIPE_WEBHOOK_SECRET &&
    !!process.env.STRIPE_SECRET_KEY &&
    (process.env.VERCEL_ENV !== "production" ||
      process.env.STRIPE_SECRET_KEY.startsWith("sk_live_"));
  return {
    enabled,
    graceDays: row?.graceDays ?? 3,
    retired: row?.retired,
    plans: plans.map((p, i) => ({
      ...p,
      price: prices[i],
      available:
        enabled &&
        !row?.disabled.includes(p.seats) &&
        /^price_[a-zA-Z0-9]+$/.test(prices[i]) &&
        prices.filter((v) => v === prices[i]).length === 1,
    })),
  };
}
export function benefits(row: Partial<Pass> | null, now = new Date()) {
  const paid =
    !!row?.periodEnd &&
    ((row.status === "active" && row.periodEnd > now) ||
      (row.status === "past_due" && !!row.graceUntil && row.graceUntil > now));
  const grant = !!row?.grantUntil && row.grantUntil > now;
  const seats = Math.max(
    paid ? (planFor(row?.seats)?.seats ?? 0) : 0,
    grant ? (planFor(row?.grantSeats)?.seats ?? 0) : 0,
  );
  return {
    active: seats > 0,
    additionalPartySlots: seats,
    exclusiveGamesIncluded: seats > 0,
    adFree: seats > 0,
    status: row?.status ?? "none",
    paidSeats: row?.seats ?? 0,
    periodEnd: row?.periodEnd ?? null,
    cancelAtEnd: !!row?.cancelAtEnd,
    nextSeats: row?.nextSeats ?? null,
    pendingUpgrade: !!row?.pendingUpgrade,
    graceUntil: row?.graceUntil ?? null,
    grantUntil: grant ? row?.grantUntil : null,
    subscribed: !!row?.subscriptionId,
  };
}
export async function membership(id?: string | null) {
  if (!id) return benefits(null);
  await dbConnect();
  return benefits(await Passes.findById(id).lean());
}
export async function seatMap(ids: string[]) {
  if (!ids.length) return new Map<string, number>();
  await dbConnect();
  const active = await Passes.find({
    _id: { $in: [...new Set(ids)] },
    $or: [
      { status: { $in: ["active", "past_due"] } },
      { grantUntil: { $gt: new Date() } },
    ],
  }).lean();
  return new Map(
    active.map((row) => [row._id, benefits(row).additionalPartySlots]),
  );
}
export function largest(ids: string[], map: Map<string, number>) {
  return ids.reduce((n, id) => Math.max(n, map.get(id) || 0), 0);
}
