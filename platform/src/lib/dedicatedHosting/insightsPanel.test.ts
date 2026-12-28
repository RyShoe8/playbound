import { describe, expect, it } from "vitest";
import { playTime, summarize } from "../../../public/library-owned/insightsPanel.mjs";
import { RIGHTS } from "../../../public/library-owned/accessRights.mjs";
import { GRANTABLE } from "./access";

describe("insights numbers", () => {
  const now = new Date(2026, 4, 30, 12);
  const at = (day: number, hour: number) => new Date(2026, 4, day, hour).toISOString();
  it("groups hours into the viewer's days and finds the busiest", () => {
    const sum = summarize([{ at: at(29, 20), peak: 4, minutes: 200 }, { at: at(29, 21), peak: 6, minutes: 90 }, { at: at(23, 20), peak: 1, minutes: 30 }, { at: at(1, 1), peak: 9, minutes: 900 }], 7, now);
    expect(sum.days).toHaveLength(7);
    // May 23 falls outside the last seven days.
    expect(sum).toMatchObject({ minutes: 290, peak: 6, busiestHour: 20, busiestDay: 5 });
  });
  it("has no busiest day before anyone played", () => {
    expect(summarize([], 7, now)).toMatchObject({ peak: 0, busiestDay: null, busiestHour: null });
  });
  it("writes play time plainly", () => {
    expect([playTime(45), playTime(90), playTime(1234)]).toEqual(["45 min", "1.5 h", "21 h"]);
  });
});

it("offers a checkbox for every right an owner can give, and no others", () => {
  expect(RIGHTS.flatMap(([, rows]) => rows.map(([id]) => `server:${id}`)).sort()).toEqual([...GRANTABLE].sort());
});
