import { describe, expect, it } from "vitest";
import { GET, POST, PATCH } from "@/app/api/admin/events/nightly/route";
import { scheduledKind, canOpenScheduled } from "./scheduled";
import { EVENT_TYPES } from "./types";
import { validTimezone } from "./time";

describe("Retired event planner",()=>{
  it("keeps existing invitations usable as scheduled parties for every client",()=>{
    expect(EVENT_TYPES).toEqual(["party","tournament","campaign"]);
    for (const preview of [false,true]) {
      expect(scheduledKind("game_night",preview)).toBe("party");
      expect(canOpenScheduled({eventType:"game_night",status:"published",startsAt:new Date(0)},preview,100)).toBe(true);
    }
  });
  it("never starts or updates the old planner",async()=>{
    for(const route of [GET,POST,PATCH]) expect((await route()).status).toBe(410);
  });
  it("still validates tournament time zones",()=>{
    expect(validTimezone("America/Chicago")).toBe(true);
    expect(validTimezone("Unknown/Moon")).toBe(false);
  });
});
