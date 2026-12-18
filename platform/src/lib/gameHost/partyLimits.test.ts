import { expect, it } from "vitest";
import { hostedPartyLimit } from "./partyLimits";
import { describeCapacity, canSeatAnother } from "@/lib/entitlements/slots";

it("keeps the +4 boost within the actual dedicated room", () => {
  const absoluteCap = hostedPartyLimit({ gameSlug: "core-keeper", hostMode: "dedicated" })!;
  const ctx = { absoluteCap, freeHardCap: 8, planSlots: 0, memberCount: 8, poolAvailable: 24, boostSeats: 4, boostState: "active" as const };
  expect(describeCapacity(ctx).cap).toBe(8);
  expect(canSeatAnother(ctx).ok).toBe(false);
  expect(describeCapacity({ ...ctx, planSlots: 6, memberCount: 6 }).seatsRemaining).toBe(2);
});

it("uses the edition recipe and leaves social groups alone", () => {
  expect(hostedPartyLimit({gameSlug:"quake-ii-enhanced", editionSlug:"original", hostMode:"dedicated"})).toBe(16);
  expect(hostedPartyLimit({gameSlug:"core-keeper", hostMode:"public"})).toBeUndefined();
  expect(hostedPartyLimit({gameSlug:"core-keeper", hostMode:"self"})).toBeUndefined();
  expect(hostedPartyLimit({})).toBeUndefined();
});
