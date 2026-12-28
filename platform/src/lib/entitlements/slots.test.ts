import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  baseSeats,
  canSeatAnother,
  describeCapacity,
  joinNeedsBoost,
  partyCapacity,
  poolSlotsUsed,
  seatsRemaining,
  unusedPlanSlots,
  type SlotContext,
} from "@/lib/entitlements/slots";
import { poolAtBoostReserve } from "@/lib/entitlements/pool";

/**
 * Party seats: a base size plus the Crew benefit.
 *
 * Base is the free party size on community hosting, or the subscription
 * slots a party runs on. A hosting subscriber in the party adds 4 seats,
 * whatever their plan size. Seats outside the subscription draw on the shared
 * free pool, so a busy pool can still stop a party short of its cap.
 */

const ctx = (over: Partial<SlotContext> = {}): SlotContext => ({
  planSlots: 0,
  poolAvailable: 100,
  memberCount: 1,
  freeHardCap: 8,
  absoluteCap: 500,
  boostSeats: 4,
  boostState: "off",
  ...over,
});

describe("the table from the plan", () => {
  it.each([
    ["community hosting", 0, 8, 12],
    ["4 subscription slots", 4, 4, 8],
    ["8 subscription slots", 8, 8, 12],
    ["16 subscription slots", 16, 16, 20],
  ])("%s: base %#", (_label, planSlots, base, boosted) => {
    expect(describeCapacity(ctx({ planSlots })).cap).toBe(base);
    expect(describeCapacity(ctx({ planSlots, boostState: "available" })).cap).toBe(boosted);
    expect(describeCapacity(ctx({ planSlots, boostState: "active" })).cap).toBe(boosted);
  });

  it("Crew adds the same 4 seats whatever the plan size", () => {
    expect(describeCapacity(ctx({ planSlots: 32, boostState: "active" })).cap).toBe(36);
  });

  it("free pool on top of plan slots is not a thing any more", () => {
    // The old rule let a 4-slot plan with 16 free pool seats seat 20.
    expect(partyCapacity(ctx({ planSlots: 4, poolAvailable: 16 }))).toBe(4);
    expect(partyCapacity(ctx({ planSlots: 4, poolAvailable: 16, boostState: "active" }))).toBe(8);
  });
});

describe("Crew states that add no seats", () => {
  it.each(["off", "none", "elsewhere", "busy"] as const)("%s keeps the base size", (boostState) => {
    expect(describeCapacity(ctx({ boostState })).cap).toBe(8);
  });
});

describe("what a party costs the pool", () => {
  it("subscription slots cover the first members, host included", () => {
    expect(poolSlotsUsed(4, 4)).toBe(0);
    expect(poolSlotsUsed(5, 4)).toBe(1);
  });

  it("a community party draws on the pool from its first member", () => {
    expect(poolSlotsUsed(3, 0)).toBe(3);
  });

  it("unused subscription slots are reported", () => {
    expect(unusedPlanSlots(1, 4)).toBe(3);
    expect(unusedPlanSlots(6, 4)).toBe(0);
  });

  it("a dry pool stops a community party short of its cap", () => {
    const c = ctx({ memberCount: 3, poolAvailable: 2 });
    expect(partyCapacity(c)).toBe(5);
    expect(seatsRemaining(c)).toBe(2);
  });

  it("subscription seats still fill with a dry pool, Crew seats do not", () => {
    const c = ctx({ planSlots: 8, memberCount: 3, poolAvailable: 0, boostState: "active" });
    expect(partyCapacity(c)).toBe(8);
  });
});

describe("claiming Crew", () => {
  it("is needed only when the party is at its base size", () => {
    expect(joinNeedsBoost(ctx({ memberCount: 7, boostState: "available" }))).toBe(false);
    expect(joinNeedsBoost(ctx({ memberCount: 8, boostState: "available" }))).toBe(true);
  });

  it("is not claimed twice", () => {
    expect(joinNeedsBoost(ctx({ memberCount: 9, boostState: "active" }))).toBe(false);
  });

  it("is never needed without a subscriber", () => {
    expect(joinNeedsBoost(ctx({ memberCount: 8, boostState: "none" }))).toBe(false);
  });

  it("base size follows subscription slots", () => {
    expect(baseSeats(ctx({ planSlots: 12 }))).toBe(12);
    expect(baseSeats(ctx({ planSlots: 0 }))).toBe(8);
  });
});

describe("seating one more", () => {
  it("allows the ninth player when Crew is available", () => {
    expect(canSeatAnother(ctx({ memberCount: 8, boostState: "available" })).ok).toBe(true);
  });

  it("refuses at 12 even with Crew", () => {
    const r = canSeatAnother(ctx({ memberCount: 12, boostState: "active" }));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/full at 12/);
  });

  it("offers Crew to a full party with no subscriber", () => {
    const r = canSeatAnother(ctx({ memberCount: 8, boostState: "none" }));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Arena subscribers can bring up to 4 more friends with Crew/);
  });

  it("explains a busy pool without an upsell", () => {
    const r = canSeatAnother(ctx({ memberCount: 8, boostState: "busy" }));
    expect(r.reason).toMatch(/Community hosting is busy/);
    expect(r.reason).not.toMatch(/subscri/i);
  });

  it("explains Crew in use in another party on the plan", () => {
    expect(canSeatAnother(ctx({ memberCount: 8, boostState: "elsewhere" })).reason).toMatch(/another party/);
  });

  it("does not upsell when Crew is off", () => {
    const r = canSeatAnother(ctx({ memberCount: 8, boostState: "off" }));
    expect(r.reason).not.toMatch(/Crew/);
  });

  it("refuses when the pool is dry under the cap", () => {
    expect(canSeatAnother(ctx({ memberCount: 3, poolAvailable: 0 })).reason).toMatch(/free party slots are in use/);
  });

  it("allows a subscription seat with a dry pool", () => {
    expect(canSeatAnother(ctx({ planSlots: 8, memberCount: 3, poolAvailable: 0 })).ok).toBe(true);
  });
});

describe("what the party screen is told", () => {
  it("uses the same Crew badge in the launcher and on the web", () => {
    const badge = readFileSync(path.resolve("public/crew.svg"), "utf8").replace(/\r/g, "").trim();
    expect(badge).toContain("PlayBound Crew");
    expect(readFileSync(path.resolve("../launcher/renderer/crew.svg"), "utf8").replace(/\r/g, "").trim()).toBe(badge);
  });
  it.each([[17, 18], [0, 18], [0, 0], [17, 25]])("shows %i free out of %i community slots independently of party limits", (available, pool) => {
    const slots = ctx({ poolAvailable: available + 2, pool: { available, pool }, freeHardCap: 4 });
    expect(describeCapacity(slots)).toMatchObject({ poolAvailable: available, poolTotal: pool, cap: 4 });
  });

  it("keeps the free count without inventing a total when there is no snapshot", () => {
    const d = describeCapacity(ctx({ poolAvailable: 0 }));
    expect(d.poolAvailable).toBe(0);
    expect(d.poolTotal).toBeUndefined();
  });

  it("counts occupied Crew seats against the community pool, even when the party has a plan", () => {
    const used = poolSlotsUsed(5, 4);
    const d = describeCapacity(ctx({ planSlots: 4, memberCount: 5, boostState: "active", poolAvailable: 18 - used, pool: { pool: 18, available: 18 - used } }));
    expect(d).toMatchObject({ poolAvailable: 17, poolTotal: 18, cap: 8, seatsRemaining: 3, boost: { extraSeats: 4 } });
  });

  it("counts only Crew slots beyond Multi Pass and within the game limit", () => {
    const d = describeCapacity(ctx({ freeHardCap: 4, multiPassSeats: 2, absoluteCap: 7, boostState: "available" }));
    expect(d).toMatchObject({ cap: 7, boost: { extraSeats: 1 } });
    expect(describeCapacity(ctx({ multiPassSeats: 4, boostState: "available" })).boost.extraSeats).toBe(0);
    expect(describeCapacity(ctx({ boostState: "off" })).boost.extraSeats).toBe(0);
  });

  it("reports base, Crew and the upsell flag", () => {
    const d = describeCapacity(ctx({ memberCount: 8, boostState: "none" }));
    expect(d).toMatchObject({ baseSeats: 8, cap: 8, capIsFreeLimit: true, boost: { state: "none", seats: 4 } });
  });

  it("no upsell flag when Crew is active", () => {
    expect(describeCapacity(ctx({ memberCount: 9, boostState: "active" })).capIsFreeLimit).toBe(false);
  });
});

describe("the free pool reserve", () => {
  it("pauses new Crew activations at or under 20% of the pool", () => {
    expect(poolAtBoostReserve({ pool: 200, available: 40 }, 20)).toBe(true);
    expect(poolAtBoostReserve({ pool: 200, available: 41 }, 20)).toBe(false);
  });

  it("zero reserve only blocks an empty pool", () => {
    expect(poolAtBoostReserve({ pool: 200, available: 0 }, 0)).toBe(true);
    expect(poolAtBoostReserve({ pool: 200, available: 1 }, 0)).toBe(false);
  });
});

describe("numbers that should not crash it", () => {
  it("treats missing, negative and fractional figures as zero or floored", () => {
    const c = ctx({ planSlots: -3, poolAvailable: Number.NaN, memberCount: 2.7, boostSeats: -1, boostState: "active" });
    expect(partyCapacity(c)).toBe(2);
    expect(seatsRemaining(c)).toBe(0);
  });

  it("the runaway guard bounds an absurd plan", () => {
    expect(describeCapacity(ctx({ planSlots: 9999, absoluteCap: 500 })).cap).toBe(500);
  });
});

describe("settings live in the admin document", () => {
  const read = (...p: string[]) => readFileSync(path.join(process.cwd(), ...p), "utf8");

  it("Crew is configurable without a deploy", () => {
    const model = read("src", "lib", "models", "PlatformLimits.ts");
    for (const field of ["freePartySlotPool", "maxFreePartySize", "partyBoostEnabled", "partyBoostSeats", "partyBoostPoolReservePercent"]) {
      expect(model).toMatch(new RegExp(`${field}: \\{ type:`));
    }
    expect(model).toMatch(/partyBoostEnabled: \{ type: Boolean, default: false \}/);
    expect(model).toMatch(/partyBoostPoolReservePercent: \{ type: Number, default: 20/);
  });
});
