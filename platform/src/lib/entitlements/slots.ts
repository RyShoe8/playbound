/**
 * Party seat arithmetic.
 *
 * Every party has a base size that Crew can increase.
 *
 *   base seats   — what the party runs on. A party on free community hosting
 *                  gets the admin's free size (8 by default). A party running
 *                  on a hosting subscription's slots gets the slots it holds.
 *   Crew        — a fixed number of extra seats (4 by default) that any
 *                  hosting subscriber in the party adds. One boost per party,
 *                  and one boost in use per subscription at a time.
 *
 * Seats are funded from two places. Members the party's subscription slots
 * cover cost the community pool nothing; everyone else, boosted seats
 * included, draws on the pool. So a full pool can still stop a party below
 * its cap, and the screen has to show what is left rather than a fixed number.
 *
 * Deliberately not "plan slots plus whatever the pool has spare": that let a
 * 4-slot plan seat dozens from free capacity. The boost is a flat number so
 * what a subscriber can take from the pool is predictable whatever they buy.
 *
 * Pure functions, no database — the same reason partyRules.ts is pure. The
 * accounting that feeds these lives in entitlements/pool.ts.
 */

/**
 * Where this party stands with Crew.
 *
 *   off        — boosts are turned off platform-wide.
 *   none       — nobody in the party has a hosting subscription.
 *   available  — a subscriber is here and their plan's boost is free.
 *   active     — this party holds a boost.
 *   elsewhere  — every subscriber here has their plan's boost in another party.
 *   busy       — a boost is possible but the community pool is down to the
 *                seats reserved for free players.
 */
export type BoostState = "off" | "none" | "available" | "active" | "elsewhere" | "busy";

/** What a party draws on, at one moment. */
export type SlotContext = {
  /**
   * Hosting subscription slots this party runs on. Zero for a party on free
   * community hosting, which is every party until it is started on a plan.
   */
  planSlots: number;
  /**
   * Pool slots not currently claimed by anyone, platform-wide.
   *
   * Already net of this party: members already seated are counted in
   * memberCount, and their pool slots are not counted here too.
   */
  poolAvailable: number;
  /** Shared pool snapshot before any adjustments for a potential joining member. */
  pool?: { pool: number; available: number };
  /** Members already in the party, including the host. */
  memberCount: number;
  /** Base size of a party on free community hosting (admin setting). */
  freeHardCap: number;
  /**
   * The largest party the schema can store, for anyone.
   *
   * Structural, not policy: Party validates members.length against it.
   */
  absoluteCap: number;
  /** Seats Crew can add (admin setting, 4 by default). */
  boostSeats?: number;
  multiPassSeats?: number;
  /** This party's boost standing. Absent reads as "off". */
  boostState?: BoostState;
};

function boostState(ctx: Pick<SlotContext, "boostState">): BoostState {
  return ctx.boostState ?? "off";
}

/** Seats the party has before any boost. */
export function baseSeats(ctx: Pick<SlotContext, "planSlots" | "freeHardCap" | "absoluteCap">): number {
  const base = safe(ctx.planSlots) > 0 ? safe(ctx.planSlots) : safe(ctx.freeHardCap);
  return Math.min(base, safe(ctx.absoluteCap));
}

/** Seats the boost adds right now: only when this party holds or can take one. */
export function usableBoostSeats(ctx: Pick<SlotContext, "boostSeats" | "boostState">): number {
  const state = boostState(ctx);
  return state === "available" || state === "active" ? safe(ctx.boostSeats) : 0;
}

/** The cap that actually applies to this party. */
export function effectiveCap(ctx: SlotContext): number {
  return Math.min(baseSeats(ctx) + Math.max(usableBoostSeats(ctx),safe(ctx.multiPassSeats)), safe(ctx.absoluteCap));
}

/**
 * How many of a party's members are drawing on the shared pool.
 *
 * Subscription slots cover the first `planSlots` members, host included.
 * Everyone beyond that is on the pool.
 */
export function poolSlotsUsed(memberCount: number, planSlots: number): number {
  return Math.max(0, safe(memberCount) - safe(planSlots));
}

/** Subscription slots this party holds and has not filled yet. */
export function unusedPlanSlots(memberCount: number, planSlots: number): number {
  return Math.max(0, safe(planSlots) - safe(memberCount));
}

/** A pass funds its own seats. A member joining with a pass can release
 * community seats already occupied by the group, even at a full pool. */
function funded(ctx:SlotContext){
  return safe(ctx.planSlots)+safe(ctx.multiPassSeats);
}

/** Crew and Multi Pass overlap. Show only the increase still possible under the game limit. */
function crewSlots(ctx: SlotContext) {
  if (boostState(ctx) === "off") return 0;
  const limit = Math.min(safe(ctx.absoluteCap), baseSeats(ctx) + safe(ctx.boostSeats));
  return Math.max(0, limit - baseSeats(ctx) - safe(ctx.multiPassSeats));
}

export function partySizeLimit(maxSize:number,ctx:SlotContext){
  const base=baseSeats(ctx);
  return Math.min(ctx.absoluteCap,maxSize<base||!ctx.multiPassSeats?maxSize:effectiveCap(ctx),effectiveCap(ctx));
}

/** The largest this party can be right now. */
export function partyCapacity(ctx: SlotContext): number {
  const members = safe(ctx.memberCount);
  const headroom = unusedPlanSlots(members, funded(ctx)) + safe(ctx.poolAvailable);
  return Math.min(members + headroom, effectiveCap(ctx));
}

/** Seats a party could still fill, right now. */
export function seatsRemaining(ctx: SlotContext): number {
  return Math.max(0, partyCapacity(ctx) - safe(ctx.memberCount));
}

/**
 * Whether seating one more person means taking the party's boost.
 *
 * True only when the party is at its base size and does not hold a boost yet.
 * Joins call this to claim the boost in the same step as the seat, so a boost
 * is only ever taken when someone actually needs one of its seats.
 */
export function joinNeedsBoost(ctx: SlotContext): boolean {
  return boostState(ctx) === "available" && safe(ctx.boostSeats)>safe(ctx.multiPassSeats) && safe(ctx.memberCount) >= baseSeats(ctx)+safe(ctx.multiPassSeats);
}

/**
 * Whether one more person can join, and why not when they cannot.
 *
 * The reasons are written for the person reading them: a busy pool is
 * temporary, a boost in use elsewhere is about their plan, and a party with no
 * subscriber in it is the one place an upsell helps.
 */
export function canSeatAnother(ctx: SlotContext): { ok: boolean; reason?: string } {
  const members = safe(ctx.memberCount);
  const cap = effectiveCap(ctx);
  const state = boostState(ctx);
  if (members >= cap) {
    if (members >= safe(ctx.absoluteCap)) {
      return { ok: false, reason: `Parties cannot exceed ${safe(ctx.absoluteCap)} players` };
    }
    if (state === "busy" && crewSlots(ctx) > 0) {
      return {
        ok: false,
        reason:
          "Community hosting is busy, so Crew can't add seats right now. Host on your PC, find a server, or try again shortly.",
      };
    }
    if (state === "elsewhere" && crewSlots(ctx) > 0) {
      return { ok: false, reason: "Party full. Crew is already in use in another party on this hosting plan." };
    }
    if (state === "none" && crewSlots(ctx) > 0) {
      return {
        ok: false,
        reason: `Party full. Arena subscribers can bring up to ${crewSlots(ctx)} more ${crewSlots(ctx) === 1 ? "friend" : "friends"} with Crew when community slots are free.`,
      };
    }
    return { ok: false, reason: `This party is full at ${cap} players` };
  }
  if (unusedPlanSlots(members, funded(ctx)) > 0) return { ok: true };
  if (safe(ctx.poolAvailable) > 0) return { ok: true };
  return {
    ok: false,
    reason: "All free party slots are in use right now. Try again shortly.",
  };
}

/** What the party screen shows. */
export function describeCapacity(ctx: SlotContext): {
  capacity: number;
  seatsRemaining: number;
  fromPlan: number;
  fromPool: number;
  multiPassSeats?: number;
  poolAvailable: number;
  poolTotal?: number;
  atHardCap: boolean;
  cap: number;
  /** True when Crew would lift the cap if a subscriber were here. */
  capIsFreeLimit: boolean;
  baseSeats: number;
  boost: { state: BoostState; seats: number; extraSeats: number };
} {
  const members = safe(ctx.memberCount);
  const capacity = partyCapacity(ctx);
  const fromPlan = Math.min(safe(ctx.planSlots), capacity);
  const cap = effectiveCap(ctx);
  return {
    capacity,
    seatsRemaining: Math.max(0, capacity - members),
    fromPlan,
    ...(ctx.multiPassSeats ? {multiPassSeats:ctx.multiPassSeats}:{}),
    fromPool: Math.max(0, capacity - fromPlan - safe(ctx.multiPassSeats)),
    poolAvailable: safe(ctx.pool?.available ?? ctx.poolAvailable),
    ...(ctx.pool ? { poolTotal: safe(ctx.pool.pool) } : {}),
    atHardCap: capacity >= cap,
    cap,
    capIsFreeLimit: boostState(ctx) === "none" && crewSlots(ctx) > 0,
    baseSeats: baseSeats(ctx),
    boost: { state: boostState(ctx), seats: safe(ctx.boostSeats), extraSeats: crewSlots(ctx) },
  };
}

/**
 * A negative or absent figure is zero, not a crash and not a negative seat.
 *
 * These numbers arrive from a settings document an admin edits and from live
 * aggregation, so "missing" and "somehow below zero" are both reachable.
 */
function safe(n: number | null | undefined): number {
  return Number.isFinite(n) && (n as number) > 0 ? Math.floor(n as number) : 0;
}
