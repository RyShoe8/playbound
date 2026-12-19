import { it, expect } from "vitest";
import { parkExtension, validPark, PARK_LIMIT } from "./park";
import { isPendingDedicatedProfile } from "./pendingGames";
it("only accepts the selected park payload bounded by the upload limit", () => {
  expect(isPendingDedicatedProfile("rollercoaster-tycoon:openrct2")).toBe(false);
  expect(parkExtension("Scenario.SC6")).toBe("sc6");
  expect(parkExtension("Park.park.exe")).toBeNull();
  expect(validPark("sc6."+Buffer.alloc(500).toString("base64"))).toBe(true);
  for(const name of ["park.","exe."+"A".repeat(16),"../park."+"A".repeat(16),"sv6."+"A".repeat(4*PARK_LIMIT/3+4)])
    expect(validPark(name)).toBe(false);
});
