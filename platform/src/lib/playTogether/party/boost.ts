import { Types } from "mongoose";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import { capacitySource, getPartySlotContext, LIVE_STATUSES } from "@/lib/entitlements/pool";
import { baseSeats } from "@/lib/entitlements/slots";

/**
 * Party Boost claims and releases.
 *
 * A boost is held on the party document. Taking one is a conditional update
 * (the party must not already hold one), backed by a unique partial index on
 * `boost.subscriptionId` across live parties, so the owner and an admin of the
 * same plan cannot both take its boost at the same moment.
 */

function isDuplicateKey(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: number }).code === 11000);
}

/**
 * Take a boost for this party from `candidate`'s subscription.
 *
 * Also lifts the party's own size limit to fit the boosted seats, unless the
 * host deliberately set it below the base size (then the boost is never
 * reached and the limit is theirs).
 */
export async function claimBoost(
  partyId: string,
  candidate: { userId: string; subscriptionId: string },
  seats: number,
  base: number
): Promise<{ ok: true } | { ok: false; reason: string }> {
  await dbConnect();
  try {
    const res = await Party.updateOne(
      {
        _id: partyId,
        status: { $in: LIVE_STATUSES },
        $or: [{ boost: null }, { boost: { $exists: false } }],
      },
      [
        {
          $set: {
            boost: {
              userId: new Types.ObjectId(candidate.userId),
              subscriptionId: new Types.ObjectId(candidate.subscriptionId),
              seats,
              claimedAt: "$$NOW",
            },
            maxSize: {
              $cond: [{ $gte: ["$maxSize", base] }, { $max: ["$maxSize", base + seats] }, "$maxSize"],
            },
          },
        },
      ]
    );
    if (res.modifiedCount) return { ok: true };
    // Someone else boosted this party first: that is fine, the seat exists.
    const doc = (await Party.findById(partyId).select({ boost: 1 }).lean()) as { boost?: unknown } | null;
    if (doc?.boost) return { ok: true };
    return { ok: false, reason: "Party is not accepting members" };
  } catch (err) {
    if (isDuplicateKey(err)) {
      return { ok: false, reason: "Party full. Party Boost is already in use in another party on this hosting plan." };
    }
    throw err;
  }
}

/**
 * Keep a party's boost honest after someone leaves.
 *
 *   - Back at or under base size: give the boost back.
 *   - The person who boosted left: hand it to another subscriber here, if any.
 *   - Otherwise keep it, so nobody already seated is removed.
 *
 * Best effort: a failure leaves the boost where it was, which never removes
 * anyone, and the next leave or the party ending settles it.
 */
export async function rebalanceBoost(partyId: string): Promise<void> {
  try {
    await dbConnect();
    const doc = (await Party.findById(partyId)
      .select({ leaderId: 1, members: 1, gameSlug: 1, editionSlug: 1, hostMode: 1, "hosted.roomId": 1, boost: 1, subscriptionSlots: 1, status: 1 })
      .lean()) as Record<string, unknown> | null;
    if (!doc || !doc.boost) return;
    const boost = doc.boost as { userId: unknown; subscriptionId: unknown };
    const members = (doc.members as Array<{ userId: unknown }>) || [];
    const ctxNoBoost = await getPartySlotContext({
      leaderId: String(doc.leaderId),
      memberCount: members.length,
      party: { ...capacitySource(doc), boost: null },
    });
    if (members.length <= baseSeats(ctxNoBoost) || !LIVE_STATUSES.includes(String(doc.status) as (typeof LIVE_STATUSES)[number])) {
      await Party.updateOne({ _id: partyId, "boost.subscriptionId": boost.subscriptionId }, { $set: { boost: null } });
      return;
    }
    if (members.some((m) => String(m.userId) === String(boost.userId))) return;

    // The booster left with boosted seats filled. Another subscriber here takes it over.
    const next = ctxNoBoost.boostCandidate;
    if (!next) return;
    try {
      await Party.updateOne(
        { _id: partyId, "boost.subscriptionId": boost.subscriptionId },
        {
          $set: {
            "boost.userId": new Types.ObjectId(next.userId),
            "boost.subscriptionId": new Types.ObjectId(next.subscriptionId),
            "boost.claimedAt": new Date(),
          },
        }
      );
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
    }
  } catch (err) {
    console.warn(`[party] boost rebalance for ${partyId}:`, err instanceof Error ? err.message : err);
  }
}
