import {largest,seatMap} from "@/lib/multiPass/store";
import { hostedPartyLimit } from "@/lib/gameHost/partyLimits";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import PlatformLimits from "@/lib/models/PlatformLimits";
import { Types } from "mongoose";
import { poolSlotsUsed, type BoostState } from "@/lib/entitlements/slots";
import { subscriptionsHeldBy } from "@/lib/entitlements/subscriber";
import { PARTY_STRUCTURAL_MAX } from "@/lib/playTogether/types";


/**
 * How much of the shared party pool is spoken for right now.
 *
 * Counted from live parties rather than kept as a running total. A counter is
 * exact until something dies without decrementing it — a crashed process, a
 * party that ends by timeout, a member removed by a path that forgot — and
 * then it drifts upward forever and the pool silently shrinks. Recomputing
 * cannot drift: whatever the parties say is true by definition.
 *
 * The cost is an aggregate per read, so callers that need it repeatedly should
 * hold the result for the length of one request rather than asking again.
 */

/** Statuses that hold slots. An ended party has released everything. */
export const LIVE_STATUSES = ["forming", "ready", "launching", "playing"] as const;

export type PoolStatus = {
  /** Total free seats the platform funds. */
  pool: number;
  /** Seats held by live parties right now. */
  inUse: number;
  /** Seats anyone could still claim. */
  available: number;
  /** The largest a party can get without a subscription. */
  maxFreePartySize: number;
};

/** Read limits without writing; the admin update creates the singleton if needed. */
export async function getPlatformLimits() {
  await dbConnect();
  const doc = await PlatformLimits.findOne({ singletonKey: "default" }).lean();
  const limits = (doc ?? {}) as {
    freePartySlotPool?: number;
    maxFreePartySize?: number;
    launcherAutoUpdates?: boolean;
    partyBoostEnabled?: boolean;
    partyBoostSeats?: number;
    partyBoostPoolReservePercent?: number;
      savedWorldRetentionDays?: number;
    /* Earlier names for the free cap, read so a live document is not lost. */
    freePartyHardCap?: number;
    partyHardCap?: number;
  };
  /*
   * Defaults applied on read rather than trusted from the schema, so a
   * document written before a field existed still answers sensibly instead of
   * returning undefined into the arithmetic.
   */
  return {
    launcherAutoUpdates: limits.launcherAutoUpdates !== false,
    freePartySlotPool: limits.freePartySlotPool ?? 200,
    maxFreePartySize:
      limits.maxFreePartySize ?? limits.freePartyHardCap ?? limits.partyHardCap ?? 8,
    partyBoostEnabled: limits.partyBoostEnabled === true,
    partyBoostSeats: limits.partyBoostSeats ?? 4,
    partyBoostPoolReservePercent: limits.partyBoostPoolReservePercent ?? 20,
    savedWorldRetentionDays: limits.savedWorldRetentionDays ?? 30,
  };
}

/**
 * Pool usage across every live party.
 *
 * A party costs the pool whatever its subscription slots do not cover. A
 * party on community hosting holds none, so all its members count.
 */
/*
 * Recomputing is cheap but not free, and every party payload wants the figure —
 * a client polling its party would otherwise run the aggregate on every tick.
 * Two seconds is short enough that nobody sees a stale pool and long enough
 * that one screen refresh costs one query rather than one per party.
 */
const POOL_TTL_MS = 2_000;
let poolCache: { at: number; value: PoolStatus } | null = null;

export async function getPoolStatus(options: { fresh?: boolean } = {}): Promise<PoolStatus> {
  const cached = poolCache;
  if (!options.fresh && cached && Date.now() - cached.at < POOL_TTL_MS) return cached.value;
  const value = await computePoolStatus();
  poolCache = { at: Date.now(), value };
  return value;
}

/** Drop the memo after a write, so an admin sees their own change immediately. */
export function invalidatePoolStatus() {
  poolCache = null;
  limitsCache = null;
}

async function computePoolStatus(): Promise<PoolStatus> {
  const limits = await getPlatformLimits();
  // Zero is how free parties are turned off; no separate switch for it.
  const pool = limits.freePartySlotPool;

  const live = await Party.find(
    { status: { $in: LIVE_STATUSES } },
    { members: 1, subscriptionSlots: 1 }
  ).lean();

  const ids = live.map(party=>capacitySource(party).memberIds??[]);
  const passes = await seatMap(ids.flat());
  let index=0;
  let inUse = 0;
  for (const party of live as Array<{ members?: unknown[]; subscriptionSlots?: number }>) {
    const memberCount = Array.isArray(party.members) ? party.members.length : 0;
    inUse += poolSlotsUsed(memberCount, (Number(party.subscriptionSlots)||0)+largest(ids[index++],passes));
  }

  return {
    pool,
    inUse,
    available: Math.max(0, pool - inUse),
    maxFreePartySize: limits.maxFreePartySize,
  };
}

/*
 * Party payloads read the limits on every poll; the same two-second memo as
 * the pool keeps that to one read per couple of seconds per instance.
 */
let limitsCache: { at: number; value: Awaited<ReturnType<typeof getPlatformLimits>> } | null = null;
async function cachedPlatformLimits(fresh?: boolean) {
  if (!fresh && limitsCache && Date.now() - limitsCache.at < POOL_TTL_MS) return limitsCache.value;
  const value = await getPlatformLimits();
  limitsCache = { at: Date.now(), value };
  return value;
}

/** Minimal view of a party the capacity read needs. */
export type PartyCapacitySource = {
  playerLimit?: number;
  _id?: unknown;
  memberIds?: string[];
  subscriptionSlots?: number | null;
  boost?: { userId?: unknown; subscriptionId?: unknown; seats?: number } | null;
};

/**
 * Everything one party needs to know about its own capacity.
 *
 * `poolAvailable` is reported net of this party's own claim, which is the
 * contract SlotContext documents: the members already seated are counted in
 * memberCount, so counting their slots as available too would seat them twice.
 *
 * `joiningUserId` counts the person asking to join as a possible booster: a
 * subscriber joining a full party brings their boost with them.
 */
export async function getPartySlotContext(opts: {
  leaderId: string | null | undefined;
  memberCount: number;
  /** Admission checks must see current usage, not the short-lived display cache. */
  fresh?: boolean;
  party?: PartyCapacitySource | null;
  joiningUserId?: string | null;
  /** For an invitation preview only. Recipients have already passed invite checks. */
  invitedUserIds?: string[];
  passes?: Map<string,number>;
}) {
  const [status, limits] = await Promise.all([getPoolStatus({ fresh: opts.fresh }), cachedPlatformLimits(opts.fresh)]);
  const members=opts.party?.memberIds??(opts.leaderId?[opts.leaderId]:[]);
  const candidates = opts.joiningUserId ? [opts.joiningUserId] : opts.invitedUserIds ?? [];
  const ids = [...members, ...candidates];
  const passes=opts.passes??await seatMap(ids);
  const multiPassSeats=largest(ids,passes);
  const planSlots = Math.max(0, Number(opts.party?.subscriptionSlots) || 0);
  const boost = await resolveBoost({
    enabled: limits.partyBoostEnabled,
    seats: limits.partyBoostSeats,
    reservePercent: limits.partyBoostPoolReservePercent,
    pool: status,
    party: opts.party ?? null,
    candidateIds: [
      ...(opts.party?.memberIds ?? []),
      ...(opts.leaderId ? [String(opts.leaderId)] : []),
      ...candidates,
    ],
  });
  return {
    planSlots,
    multiPassSeats,
    poolAvailable: status.available + Math.max(0,
      poolSlotsUsed(opts.memberCount,planSlots+largest(members,passes)) -
      poolSlotsUsed(opts.memberCount,planSlots+multiPassSeats)),
    memberCount: opts.memberCount,
    freeHardCap: status.maxFreePartySize,
    absoluteCap: Math.min(PARTY_STRUCTURAL_MAX, opts.party?.playerLimit ?? PARTY_STRUCTURAL_MAX),
    boostSeats: boost.seats,
    boostState: boost.state,
    /** Who would provide the boost if this party took one now. */
    boostCandidate: boost.candidate,
    /** Username-free id of whoever holds this party's boost. */
    boostHolderId: boost.holderId,
    savedWorldRetentionDays: limits.savedWorldRetentionDays,
    pool: status,
  };
}

export type BoostResolution = {
  state: BoostState;
  seats: number;
  candidate: { userId: string; subscriptionId: string } | null;
  holderId: string | null;
};

/** Pure: is the free pool down to the share reserved for free players? */
export function poolAtBoostReserve(pool: { pool: number; available: number }, reservePercent: number): boolean {
  const reserve = Math.ceil((Math.max(0, pool.pool) * Math.max(0, Math.min(100, reservePercent))) / 100);
  return pool.available <= reserve;
}

async function resolveBoost(input: {
  enabled: boolean;
  seats: number;
  reservePercent: number;
  pool: PoolStatus;
  party: PartyCapacitySource | null;
  candidateIds: string[];
}): Promise<BoostResolution> {
  const seats = Math.max(0, Math.floor(Number(input.seats) || 0));
  if (!input.enabled || seats === 0) return { state: "off", seats: 0, candidate: null, holderId: null };
  const held = input.party?.boost;
  if (held?.subscriptionId) {
    return { state: "active", seats: Number(held.seats) || seats, candidate: null, holderId: held.userId ? String(held.userId) : null };
  }
  const ids = [...new Set(input.candidateIds.filter(Boolean))];
  const subs = await subscriptionsHeldBy(ids);
  if (subs.size === 0) return { state: "none", seats, candidate: null, holderId: null };

  const subscriptionIds = [...new Set([...subs.values()].map((s) => s.subscriptionId))];
  const busyElsewhere = await subscriptionsBoostingElsewhere(subscriptionIds, input.party?._id);
  // Leader first, then members in roster order, then the person joining.
  const candidateId = ids.find((id) => {
    const sub = subs.get(id);
    return sub && !busyElsewhere.has(sub.subscriptionId);
  });
  if (!candidateId) return { state: "elsewhere", seats, candidate: null, holderId: null };
  if (poolAtBoostReserve(input.pool, input.reservePercent)) return { state: "busy", seats, candidate: null, holderId: null };
  return {
    state: "available",
    seats,
    candidate: { userId: candidateId, subscriptionId: subs.get(candidateId)!.subscriptionId },
    holderId: null,
  };
}

/** Subscriptions whose boost is held by a live party other than `exceptPartyId`. */
export async function subscriptionsBoostingElsewhere(subscriptionIds: string[], exceptPartyId?: unknown): Promise<Set<string>> {
  if (subscriptionIds.length === 0) return new Set();
  await dbConnect();
  const filter: Record<string, unknown> = {
    status: { $in: LIVE_STATUSES },
    "boost.subscriptionId": { $in: subscriptionIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id)) },
  };
  if (exceptPartyId && Types.ObjectId.isValid(String(exceptPartyId))) {
    filter._id = { $ne: new Types.ObjectId(String(exceptPartyId)) };
  }
  const rows = (await Party.find(filter).select({ "boost.subscriptionId": 1 }).lean()) as Array<{ boost?: { subscriptionId?: unknown } }>;
  return new Set(rows.map((r) => String(r.boost?.subscriptionId)));
}

/** The capacity-relevant view of a party document, leader first. */
export function capacitySource(doc: {
  gameSlug?: unknown;
  editionSlug?: unknown;
  hostMode?: unknown;
  hosted?: unknown;
  _id?: unknown;
  leaderId?: unknown;
  members?: Array<{ userId?: unknown }> | unknown[];
  subscriptionSlots?: number | null;
  boost?: { userId?: unknown; subscriptionId?: unknown; seats?: number } | null;
}): PartyCapacitySource {
  const memberIds = ((doc.members as Array<{ userId?: unknown }>) || []).map((m) => String(m?.userId));
  const leader = doc.leaderId ? String(doc.leaderId) : null;
  return {
    _id: doc._id,
    playerLimit: hostedPartyLimit(doc),
    memberIds: leader ? [leader, ...memberIds.filter((id) => id !== leader)] : memberIds,
    subscriptionSlots: doc.subscriptionSlots ?? 0,
    boost: doc.boost ?? null,
  };
}
