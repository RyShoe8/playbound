import { Types } from "mongoose";
import dbConnect from "@/lib/db";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";

/**
 * Who in a set of users holds a usable hosting subscription.
 *
 * A user "holds" a subscription when they own it or are one of its admins.
 * Usable means active, or past due and still inside its payment grace window;
 * the same people who can start servers can use Party Boost and host parties
 * on the plan's slots.
 */

export type HeldSubscription = {
  subscriptionId: string;
  ownerId: string;
  slotCapacity: number;
  allocatedSlots: number;
  regionKey: string;
  tier: string;
};

type SubLean = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  admins?: Array<{ userId: Types.ObjectId }>;
  status: string;
  graceUntil?: Date | null;
  slotCapacity: number;
  allocatedSlots: number;
  regionKey: string;
  tier: string;
  scheduledChange?: { targetSlots?: number } | null;
};

/** Pure: is this subscription usable at `now`? */
export function subscriptionUsable(sub: { status: string; graceUntil?: Date | string | null }, now = new Date()): boolean {
  if (sub.status === "active") return true;
  if (sub.status !== "past_due") return false;
  if (!sub.graceUntil) return true;
  return new Date(sub.graceUntil).getTime() > now.getTime();
}

/** Slots a plan can still allocate, honouring a scheduled downgrade. */
export function freePlanSlots(sub: { slotCapacity: number; allocatedSlots: number; scheduledChange?: { targetSlots?: number } | null }): number {
  const cap = Math.min(Number(sub.slotCapacity) || 0, Number(sub.scheduledChange?.targetSlots) || Number(sub.slotCapacity) || 0);
  return Math.max(0, cap - (Number(sub.allocatedSlots) || 0));
}

/**
 * Map each given user to the first usable subscription they hold.
 *
 * Owned plans are preferred over plans someone is only an admin of, so a
 * subscriber's own boost is the one their party uses.
 */
export async function subscriptionsHeldBy(userIds: string[], now = new Date()): Promise<Map<string, HeldSubscription>> {
  const ids = [...new Set(userIds.filter((id) => Types.ObjectId.isValid(id)))];
  const out = new Map<string, HeldSubscription>();
  if (ids.length === 0) return out;
  await dbConnect();
  const objectIds = ids.map((id) => new Types.ObjectId(id));
  const subs = (await DedicatedSubscription.find({
    status: { $in: ["active", "past_due"] },
    $or: [{ userId: { $in: objectIds } }, { "admins.userId": { $in: objectIds } }],
  })
    .select({ userId: 1, admins: 1, status: 1, graceUntil: 1, slotCapacity: 1, allocatedSlots: 1, regionKey: 1, tier: 1, scheduledChange: 1 })
    .lean()) as unknown as SubLean[];

  const usable = subs.filter((s) => subscriptionUsable(s, now));
  const toHeld = (s: SubLean): HeldSubscription => ({
    subscriptionId: String(s._id),
    ownerId: String(s.userId),
    slotCapacity: Number(s.slotCapacity) || 0,
    allocatedSlots: Number(s.allocatedSlots) || 0,
    regionKey: s.regionKey,
    tier: s.tier,
  });
  for (const id of ids) {
    const owned = usable.find((s) => String(s.userId) === id);
    const admin = usable.find((s) => (s.admins || []).some((a) => String(a.userId) === id));
    const pick = owned || admin;
    if (pick) out.set(id, toHeld(pick));
  }
  return out;
}
