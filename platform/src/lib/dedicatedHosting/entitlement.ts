/**
 * DedicatedEntitlementService — the only code that changes how many of a
 * subscription's slots are in use.
 *
 * Allocation is one conditional update: the subscription's `allocatedSlots`
 * rises by N only if the result still fits `slotCapacity` and the
 * subscription is usable. MongoDB applies that atomically, so two "Start
 * Server" requests racing on a 16-slot plan cannot start 12 + 8 = 20 — the
 * second finds 12 already held and is refused. Every path that holds slots
 * also marks the server (`slotsHeld`), which is what lets reconcile
 * recompute the total and repair a crash between the two writes.
 */
import { Types } from "mongoose";
import dbConnect from "@/lib/db";
import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import Party from "@/lib/models/Party";
import CommunityServer from "@/lib/models/CommunityServer";

/** Statuses whose servers may run. past_due keeps running through the payment grace period. */
export const RUNNABLE_STATUSES = ["active", "past_due"] as const;

export type AllocationResult =
  | { ok: true }
  | { ok: false; code: "NOT_FOUND" | "NOT_RUNNABLE" | "INSUFFICIENT_SLOTS" | "ALREADY_HELD"; error: string };

/** Reserve `slots` for `serverId`. Idempotent: a server that already holds its slots is not charged twice. */
export async function allocateSlots(subscriptionId: string, serverId: string, slots: number): Promise<AllocationResult> {
  await dbConnect();
  const claimed = await CommunityServer.findOneAndUpdate(
    { _id: serverId, dedicatedSubscriptionId: subscriptionId, slotsHeld: { $ne: true } },
    { $set: { slotsHeld: true, allocatedSlots: slots } },
    { returnDocument: "after" }
  );
  if (!claimed) {
    const server = await CommunityServer.findOne({ _id: serverId, dedicatedSubscriptionId: subscriptionId }).lean();
    if (!server) return { ok: false, code: "NOT_FOUND", error: "Server not found" };
    return { ok: false, code: "ALREADY_HELD", error: "This server is already online" };
  }
  const updated = await DedicatedSubscription.findOneAndUpdate(
    {
      _id: subscriptionId,
      status: { $in: [...RUNNABLE_STATUSES] },
      $expr: { $and: [{ $lte: [{ $add: ["$allocatedSlots", slots] }, { $min: ["$slotCapacity", { $ifNull: ["$scheduledChange.targetSlots", "$slotCapacity"] }] }] },
        { $lt: [{ $ifNull: ["$runningServers",0] }, { $ceil: { $divide: [{ $min: ["$slotCapacity", { $ifNull: ["$scheduledChange.targetSlots","$slotCapacity"] }] },8] } }] }
      ] },
    },
    { $inc: { allocatedSlots: slots, runningServers: 1 } },
    { returnDocument: "after" }
  );
  if (updated) return { ok: true };
  // Refused: give the server's claim back, then say why.
  await CommunityServer.updateOne({ _id: serverId, slotsHeld: true }, { $set: { slotsHeld: false } });
  const sub = await DedicatedSubscription.findById(subscriptionId).lean();
  if (!sub) return { ok: false, code: "NOT_FOUND", error: "Subscription not found" };
  if (!(RUNNABLE_STATUSES as readonly string[]).includes(String(sub.status))) {
    return { ok: false, code: "NOT_RUNNABLE", error: "Your hosting subscription is not active" };
  }
  const limit=Math.ceil(Math.min(Number(sub.slotCapacity),Number(sub.scheduledChange?.targetSlots)||Number(sub.slotCapacity))/8);
  if(Number(sub.runningServers)>=limit)return {ok:false,code:"INSUFFICIENT_SLOTS",error:"This plan allows "+limit+" running server(s). Stop one to start another."};
  const free = Math.max(0, Math.min(Number(sub.slotCapacity), Number(sub.scheduledChange?.targetSlots) || Number(sub.slotCapacity)) - Number(sub.allocatedSlots));
  return {
    ok: false,
    code: "INSUFFICIENT_SLOTS",
    error: `Not enough free slots: this server needs ${slots} and ${free} ${free === 1 ? "is" : "are"} free. Stop another server first.`,
  };
}

/** Give a server's slots back. Idempotent: releasing twice returns them once. */
export async function releaseSlots(serverId: string): Promise<void> {
  await dbConnect();
  const server = await CommunityServer.findOneAndUpdate(
    { _id: serverId, slotsHeld: true },
    { $set: { slotsHeld: false } },
    { returnDocument: "before" }
  ).lean();
  if (!server?.dedicatedSubscriptionId) return;
  const slots = Number(server.allocatedSlots) || 0;
  if (slots <= 0) return;
  await DedicatedSubscription.updateOne(
    { _id: server.dedicatedSubscriptionId, allocatedSlots: { $gte: slots } },
    { $inc: { allocatedSlots: -slots, runningServers: -1 } }
  );
}

const LIVE_PARTY_STATUSES = ["forming", "ready", "launching", "playing"] as const;

/**
 * Hold `slots` of a plan for a party that runs on it.
 *
 * The same conditional increment as a server start, so a party and a server
 * racing for the last slots cannot both get them. The party records what it
 * holds (`subscriptionSlots`), which is what reconcile sums and what release
 * gives back. Idempotent: a party that already holds slots is not charged
 * twice.
 */
export async function allocatePartySlots(subscriptionId: string, partyId: string, slots: number): Promise<AllocationResult> {
  await dbConnect();
  if (!Number.isInteger(slots) || slots <= 0) return { ok: false, code: "INSUFFICIENT_SLOTS", error: "Choose how many slots this party uses" };
  const claimed = await Party.findOneAndUpdate(
    { _id: partyId, status: { $in: [...LIVE_PARTY_STATUSES] }, $or: [{ subscriptionSlots: 0 }, { subscriptionSlots: { $exists: false } }] },
    { $set: { hostingSource: "subscription", subscriptionId: new Types.ObjectId(subscriptionId), subscriptionSlots: slots } },
    { returnDocument: "after" }
  );
  if (!claimed) return { ok: false, code: "ALREADY_HELD", error: "This party already uses hosting slots" };
  const updated = await DedicatedSubscription.findOneAndUpdate(
    {
      _id: subscriptionId,
      status: { $in: [...RUNNABLE_STATUSES] },
      $expr: { $lte: [{ $add: ["$allocatedSlots", slots] }, { $min: ["$slotCapacity", { $ifNull: ["$scheduledChange.targetSlots", "$slotCapacity"] }] }] },
    },
    { $inc: { allocatedSlots: slots } },
    { returnDocument: "after" }
  );
  if (updated) return { ok: true };
  await Party.updateOne(
    { _id: partyId, subscriptionSlots: slots },
    { $set: { hostingSource: "community", subscriptionId: null, subscriptionSlots: 0 } }
  );
  const sub = await DedicatedSubscription.findById(subscriptionId).lean();
  if (!sub) return { ok: false, code: "NOT_FOUND", error: "Subscription not found" };
  if (!(RUNNABLE_STATUSES as readonly string[]).includes(String(sub.status))) {
    return { ok: false, code: "NOT_RUNNABLE", error: "Your hosting subscription is not active" };
  }
  const free = Math.max(0, Math.min(Number(sub.slotCapacity), Number(sub.scheduledChange?.targetSlots) || Number(sub.slotCapacity)) - Number(sub.allocatedSlots));
  return {
    ok: false,
    code: "INSUFFICIENT_SLOTS",
    error: `Not enough free slots: this party needs ${slots} and ${free} ${free === 1 ? "is" : "are"} free.`,
  };
}

/**
 * Give a party's plan slots back. Idempotent, and safe on a party that never
 * held any. The party keeps `hostingSource` so its history says where it ran.
 */
export async function releasePartySlots(partyId: string): Promise<void> {
  await dbConnect();
  const party = (await Party.findOneAndUpdate(
    { _id: partyId, subscriptionSlots: { $gt: 0 } },
    { $set: { subscriptionSlots: 0 } },
    { returnDocument: "before" }
  ).lean()) as { subscriptionId?: unknown; subscriptionSlots?: number } | null;
  const slots = Number(party?.subscriptionSlots) || 0;
  if (!party?.subscriptionId || slots <= 0) return;
  await DedicatedSubscription.updateOne(
    { _id: party.subscriptionId, allocatedSlots: { $gte: slots } },
    { $inc: { allocatedSlots: -slots } }
  );
}

/** Release slots held by parties that have ended. Run from the hosting reconcile. */
export async function releaseEndedPartySlots(): Promise<number> {
  await dbConnect();
  const ended = (await Party.find({ subscriptionSlots: { $gt: 0 }, status: { $nin: [...LIVE_PARTY_STATUSES] } })
    .select({ _id: 1 })
    .limit(500)
    .lean()) as Array<{ _id: unknown }>;
  for (const p of ended) await releasePartySlots(String(p._id));
  return ended.length;
}

/**
 * Recompute every subscription's `allocatedSlots` from the servers that hold
 * slots. Repairs a total left wrong by a crash between the server and
 * subscription writes. Run from the hosting reconcile.
 */
export async function reconcileAllocations(): Promise<number> {
  await dbConnect();
  const [held, parties] = await Promise.all([
    CommunityServer.aggregate<{ _id: Types.ObjectId; total: number; count:number }>([
      { $match: { ownerType: "user", slotsHeld: true, dedicatedSubscriptionId: { $ne: null } } },
      { $group: { _id: "$dedicatedSubscriptionId", count: { $sum: 1 }, total: { $sum: "$allocatedSlots" } } },
    ]),
    // Live parties running on a plan hold slots too; ended ones have released theirs.
    Party.aggregate<{ _id: Types.ObjectId; total: number }>([
      { $match: { hostingSource: "subscription", subscriptionId: { $ne: null }, status: { $in: [...LIVE_PARTY_STATUSES] } } },
      { $group: { _id: "$subscriptionId", total: { $sum: "$subscriptionSlots" } } },
    ]),
  ]);
  const counts = new Map(held.map(h=>[String(h._id),h.count]));
  const totals = new Map<string, number>();
  for (const h of [...held, ...parties]) totals.set(String(h._id), (totals.get(String(h._id)) || 0) + h.total);
  let fixed = 0;
  const subs = await DedicatedSubscription.find({}).select({ allocatedSlots: 1, runningServers:1 }).lean();
  for (const sub of subs) {
    const actual = totals.get(String(sub._id)) || 0;
    const runningServers=counts.get(String(sub._id))||0;
    if (Number(sub.allocatedSlots) !== actual || runningServers!==Number(sub.runningServers||0)) {
      await DedicatedSubscription.updateOne({ _id: sub._id,allocatedSlots:sub.allocatedSlots,runningServers:sub.runningServers }, { $set: { allocatedSlots: actual,runningServers } });
      fixed += 1;
    }
  }
  return fixed;
}
