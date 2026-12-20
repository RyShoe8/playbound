import { expect, it } from "vitest";
import { freeze, evaluate, segments } from "./pilot";

const baseline = { clicks: 100, impressions: 1000, entrances: 150, actions: 50, installs: 30,
  indexed: 3, eligible: 3, queries: 10, referrals: 0, searchExits: 1 };
const rows = Array.from({length:24}, (_,i) => [true,false].map(treatment => ({
  game: (treatment ? "game-" : "control-") + i, treatment, baseline, segment: segments[i%4],
  trend: 0, mobile: .4, depth: i, owner: "editor", intent: "play",
  traits: ["Windows","Linux","macOS","broken","sparse","restricted"],
}))).flat();
const input = { rows, version: "pilot", days: 28, end: "2026-01-01" };
const plan = freeze(input);
const report = { version: "pilot", wave: 24, days: 42, start: "2026-01-02", hoursSinceWave: 1008,
  criticalErrors: 0, canonicalsPassed: true, tasksPassed: true, annotations: [],
  p75: { lcpMs: 2400, inpMs: 190, cls: .05 },
  rows: rows.map(r => ({ game: r.game, result: { ...baseline, clicks: r.treatment ? 180 : 150 } })) };
it("freezes distinct matched controls and rollout waves", () => {
  expect(plan.pairs.filter(p => p.wave === 3)).toHaveLength(3);
  expect(plan.pairs.every(p => p.distance === 0)).toBe(true);
  expect(() => freeze({ ...input, rows: rows.slice(1) })).toThrow();
  expect(() => freeze({ ...input, days: 21 })).toThrow();
});
it("compares changes to controls and requires manual safety review", () => {
  const score = evaluate(plan, report);
  expect(score.overall.clicks).toBeCloseTo(.2);
  expect(score.decision).toBe("review for expansion");
  expect(evaluate(plan, { ...report, criticalErrors: 1 }).decision).toBe("pause");
  expect(evaluate(plan, { ...report, hoursSinceWave: 30 }).decision).toBe("monitor");
  expect(evaluate(plan, { ...report, days: 30 }).decision).toBe("extend or revise");
  expect(() => evaluate(plan, { ...report, rows: [] })).toThrow();
});
