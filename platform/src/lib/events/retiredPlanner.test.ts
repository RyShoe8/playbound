import { describe, expect, it } from "vitest";
import { GET, POST, PATCH } from "@/app/api/admin/events/nightly/route";
import { canOpenScheduled } from "./scheduled";
import { EVENT_TYPES } from "./types";
import { validTimezone } from "./time";

describe("Retired event planner",()=>{
  it("only opens supported scheduled events",()=>{
    expect(EVENT_TYPES).toEqual(["party","tournament","campaign"]);
    for (const preview of [false,true]) {
      expect(canOpenScheduled({eventType:"party",status:"published",startsAt:new Date(0)},preview,100)).toBe(true);
      expect(canOpenScheduled({eventType:"game_night",status:"published",startsAt:new Date(0)},preview,100)).toBe(false);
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
