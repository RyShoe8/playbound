import { z } from "zod";
import type { Binding } from "./campaignReaders";

// https://github.com/librecorsa/librecorsa/blob/main/docs/LEAGUES.md
// This is a browser export. "official" describes the host's classification,
// not its provenance. Never use it as an automatic credit source.
const key = z.string().min(1).max(160).refine(value => value.trim() === value);
const number = z.string().regex(/^\d{1,3}$/);
const laps = z.number().int().positive().max(10000);
const race = z.object({
  format: z.literal("librecorsa-results/1"),
  generatedAt: z.string().datetime(),
  game: z.object({ build: key }),
  session: z.object({
    type: z.literal("race"), kind: z.literal("room"), raceId: key,
    official: z.literal(true), final: z.literal(true),
    track: z.object({ id: key }), laps, minutes: z.null(),
  }),
  classification: z.array(z.object({
    position: z.number().int().positive(),
    driver: z.object({ number, ai: z.literal(false).optional() }),
    status: z.literal("finished"), laps, lapsDown: z.literal(0),
    timeS: z.number().positive(), penaltyS: z.number().nonnegative(),
  })).min(2).max(128),
  incidents: z.array(z.unknown()),
});
const grid = z.object({
  attempt: key, raceId: key,
  entries: z.array(z.object({ number, account: key }).strict()).min(2).max(128),
}).strict();

export function checkLibreCorsa(b: Binding, result: unknown, entryList: unknown) {
  const r = race.parse(result);
  const g = grid.parse(entryList);
  const n = b.roster.length;
  const accounts = new Map(b.roster.map(p => [p.account, p]));
  const cars = new Map(g.entries.map(p => [p.number, p.account]));
  const generated = Date.parse(r.generatedAt);
  if (!Number.isSafeInteger(b.startedAfter) || !Number.isSafeInteger(b.endedBy) ||
      b.startedAfter <= 0 || b.endedBy <= b.startedAfter ||
      r.game.build !== b.build || r.session.track.id !== b.map || r.session.raceId !== b.match ||
      g.attempt !== b.attempt || g.raceId !== b.match || !Number.isSafeInteger(generated) ||
      generated < b.startedAfter || generated > b.endedBy || generated > Date.now() + 30000) {
    throw Error("Race, export window or grid does not match the reservation");
  }
  if (n !== r.classification.length || n !== g.entries.length || accounts.size !== n ||
      new Set(b.roster.map(p => p.id)).size !== n || b.roster.some(p => p.bot) ||
      cars.size !== n || new Set(cars.values()).size !== n) throw Error("Expected a unique human driver per numbered car");
  // The finish time already includes penalties. A lapped car, DNF, tie or
  // steward decision outside these rules must stay with a human reviewer.
  let previous = 0;
  for (const [i, row] of r.classification.entries()) {
    const account = cars.get(row.driver.number);
    if (!account || !accounts.has(account)) throw Error("Unknown or repeated car");
    cars.delete(row.driver.number);
    if (row.position !== i + 1 || row.laps !== r.session.laps || row.timeS <= previous ||
        row.penaltyS >= row.timeS || (row.timeS - row.penaltyS) * 1000 > generated - b.startedAfter) {
      throw Error("Inconsistent finish order, lap count or elapsed time");
    }
    previous = row.timeS;
  }
  return { matchedSeats: n, laps: r.session.laps, firstCar: r.classification[0].driver.number,
    hostVerified: false, finishTimeVerified: false };
}
