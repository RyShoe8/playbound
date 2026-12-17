import { describe, expect, it } from "vitest";
import { freePlanSlots, subscriptionUsable } from "@/lib/entitlements/subscriber";
import { keepsPartyWorld } from "@/lib/gameHost/provision";

describe("who can use a hosting plan for parties and boosts", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  it("active plans are usable", () => {
    expect(subscriptionUsable({ status: "active" }, now)).toBe(true);
  });
  it("past-due plans are usable inside the grace window only", () => {
    expect(subscriptionUsable({ status: "past_due", graceUntil: new Date("2026-12-17T13:00:00Z") }, now)).toBe(true);
    expect(subscriptionUsable({ status: "past_due", graceUntil: new Date("2026-12-17T11:00:00Z") }, now)).toBe(false);
  });
  it("suspended, canceled and expired plans are not", () => {
    for (const status of ["suspended", "canceled", "expired"]) expect(subscriptionUsable({ status }, now)).toBe(false);
  });
});

describe("free plan slots", () => {
  it("counts slots held by servers and parties alike", () => {
    expect(freePlanSlots({ slotCapacity: 8, allocatedSlots: 4 })).toBe(4);
  });
  it("honours a scheduled downgrade", () => {
    expect(freePlanSlots({ slotCapacity: 16, allocatedSlots: 4, scheduledChange: { targetSlots: 8 } })).toBe(4);
  });
  it("never goes negative", () => {
    expect(freePlanSlots({ slotCapacity: 8, allocatedSlots: 12 })).toBe(0);
  });
});

describe("saved worlds on hosting-plan parties are opt-in", () => {
  it("community parties keep the automatic behaviour", () => {
    expect(keepsPartyWorld({ hostingSource: "community" })).toBe(true);
    expect(keepsPartyWorld({})).toBe(true);
  });
  it("plan parties keep a world only when the leader asks or picked one", () => {
    expect(keepsPartyWorld({ hostingSource: "subscription" })).toBe(false);
    expect(keepsPartyWorld({ hostingSource: "subscription", keepWorld: true })).toBe(true);
    expect(keepsPartyWorld({ hostingSource: "subscription", savedWorldId: "abc" })).toBe(true);
  });
});
