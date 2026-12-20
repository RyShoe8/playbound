import { expect, it } from "vitest";
import { measure, released } from "./metrics";

const end = "2026-06-01";
function sample(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const base = { game: "a", id: "attempt-number" + i, installation: "installation-" + i, consent: true };
    return [{ ...base, kind: "start", at: "2026-05-10T10:00:00Z", retry: false },
      { ...base, kind: "success", at: "2026-05-10T10:02:00Z" },
      { ...base, kind: "session", seconds: i + 1, publicMultiplayer: false, mods: i < 50 ? ["example"] : [], at: "2026-05-10T11:00:00Z" }];
  }).flat();
}
it("counts each installation once, separates retries, omits identifiers and expires", () => {
  const raw = sample(100);
  const { internal, candidate } = measure([...raw, ...raw, { ...raw[0], retry: true, id: "repeat-attempt" }], "a", end);
  expect(internal.retries).toBe(1);
  expect(internal.adoption).toEqual([{ group: "mod/example", installations: 50, observedPlayers: 100 }]);
  expect(candidate.installs?.completedSeconds).toEqual({ n: 100, median: 120, p90: 120 });
  expect(candidate.sessions).toEqual({ n: 100, median: 50.5, p90: 90 });
  const payload = JSON.stringify([candidate]);
  expect(payload).not.toContain("installation-");
  expect(released("a", new Date(end), payload)?.start).toBe("2026-05-02");
  expect(released("b", new Date(end), payload)).toBeUndefined();
  expect(released("a", new Date("2026-06-08"), payload)).toBeUndefined();
  expect(released("a", new Date(end), JSON.stringify([{ ...candidate, internal }]))).toBeUndefined();
});
it("suppresses small groups, their complements and non-consenting records", () => {
  const raw = sample(50);
  expect(measure([...raw, { ...raw[0], consent: false }], "a", end).candidate.sessions).toBeUndefined();
  expect(measure(sample(99), "a", end).internal.adoption).toEqual([]);
  const { internal, candidate } = measure(sample(51).filter((_,i) => i !== 1), "a", end);
  expect(internal.totals.unknown).toBe(1);
  expect(candidate.installs).toBeUndefined();
  expect(() => measure([{ ...raw[0], ip: "private" }], "a", end)).toThrow();
});

it("separates installed file size from download size and withholds mixed populations", () => {
  const events = sample(50).map(r => r.kind === "success" ?
    {...r,installedBytes: 10485760,platform:"Linux",build:"1.3",edition:"classic"} : r);
  const {candidate} = measure(events,"a",end);
  expect(candidate.footprint).toMatchObject({n:50,medianMiB:10,p90MiB:10});
  expect(measure(events.map((r,i) => i===1 ? {...r,build:"2.0"} : r),"a",end).candidate.footprint).toBeUndefined();
  expect(released("a",new Date(end),JSON.stringify([{...candidate,footprint:{...candidate.footprint,n:99}}]))).toBeUndefined();
});

it("separates observed owner, input and comparable performance samples from public data", () => {
  const rows = sample(100).map((r,i) => r.kind === "session" ? {...r,seconds:300,edition:"classic",
    baseOwned:true,controllerUsed:i<150,performance:{build:"v1",platform:"Windows",gpuClass:"mid",
      resolution:"1080p",preset:"medium",sampleSeconds:120,frames:7200}} : r);
  const {internal,candidate} = measure(rows,"a",end);
  expect(internal.hardware[0].fps?.median).toBe(60);
  expect(internal.controllerUse).toEqual({controllers:50,measured:100});
  expect(internal.measuredAdoption).toEqual([{mod:"example",using:50,measuredOwners:100}]);
  expect(measure(rows.slice(3),"a",end).internal.hardware).toEqual([]);
  expect(JSON.stringify(candidate)).not.toMatch(/1080p|controllers|example/);
});
