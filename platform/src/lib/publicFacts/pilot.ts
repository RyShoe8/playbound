import { z } from "zod";

export const segments = ["editions", "mods", "legacy", "multiplayer"] as const;
const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,149}$/);
const count = z.number().int().nonnegative();
const totals = z.object({
  clicks: count, impressions: count, entrances: count, actions: count,
  installs: count.nullable(), indexed: count, eligible: count, queries: count,
  referrals: count, searchExits: count,
}).strict().refine(v => v.indexed <= v.eligible && v.actions <= v.entrances && v.clicks <= v.impressions);
const family = z.object({
  game: slug, segment: z.enum(segments), treatment: z.boolean(), intent: slug,
  trend: z.number(), mobile: z.number().min(0).max(1), depth: count,
  traits: z.array(z.enum(["Windows","macOS","Linux","restricted","sparse","broken"])),
  owner: z.string().trim().min(1), baseline: totals,
}).strict();
const baseline = z.object({ version: slug, days: count.min(28), end: z.iso.date(), rows: z.array(family) }).strict();
type Family = z.infer<typeof family>;
function distance(a: Family, b: Family) {
  return Math.abs(Math.log((a.baseline.impressions+1)/(b.baseline.impressions+1))) +
    Math.abs(a.mobile-b.mobile) + Math.abs(a.trend-b.trend) + Math.abs(Math.log((a.depth+1)/(b.depth+1)));
}
export function freeze(input: unknown) {
  const { rows, ...period } = baseline.parse(input);
  const pilot = rows.filter(r => r.treatment);
  if (new Set(rows.map(r => r.game)).size !== rows.length ||
      segments.some(s => pilot.filter(r => r.segment === s).length !== 6))
    throw new Error("Require unique families and six treatment games per segment.");
  const traits = new Set(pilot.flatMap(r => r.traits));
  if (traits.size !== 6) throw new Error("Missing required platform, ownership, sparse or broken-source coverage.");
  const controls = rows.filter(r => !r.treatment);
  const pairs = pilot.map((test,i) => {
    const match = controls.filter(c => c.intent === test.intent && c.segment === test.segment)
      .sort((a,b) => distance(a,test)-distance(b,test) || a.game.localeCompare(b.game))[0];
    if (!match) throw new Error("Missing matched control for " + test.game);
    controls.splice(controls.indexOf(match),1);
    return { wave: i < 3 ? 3 : i < 12 ? 12 : 24, test, match, distance: distance(test,match) };
  });
  return { ...period, pairs };
}
const observation = z.object({
  version: slug, start: z.iso.date(), days: count.positive(), hoursSinceWave: count,
  wave: z.union([z.literal(3),z.literal(12),z.literal(24)]),
  criticalErrors: count, canonicalsPassed: z.boolean(), tasksPassed: z.boolean(),
  p75: z.object({ lcpMs: count, inpMs: count, cls: z.number().nonnegative() }).nullable(),
  annotations: z.array(z.string()), rows: z.array(z.object({ game: slug, result: totals }).strict()),
}).strict();
type Totals = z.infer<typeof totals>;
function sum(rows: Totals[]) {
  const values = (key: keyof Totals) => rows.reduce((n,r) => n + (r[key] ?? 0),0);
  const rate = (n: number,d: number) => d ? n/d : null;
  return { clicks: values("clicks"), impressions: values("impressions"), ctr: rate(values("clicks"),values("impressions")),
    entrances: values("entrances"), actionRate: rate(values("actions"),values("entrances")),
    installs: rows.every(r => r.installs !== null) ? values("installs") : null, indexed: values("indexed"),
    eligible: values("eligible"), familyQueries: values("queries"), referrals: values("referrals"), searchExits: values("searchExits") };
}
export function evaluate(plan: ReturnType<typeof freeze>, input: unknown) {
  const o = observation.parse(input);
  const pairs = plan.pairs.filter(p => p.wave <= o.wave);
  const after = new Map(o.rows.map(r => [r.game, r.result]));
  if (o.version !== plan.version || o.start < plan.end || after.size !== o.rows.length ||
      pairs.some(p => !after.has(p.test.game) || !after.has(p.match.game))) throw new Error("Check dates, assignments and observation coverage.");
  function score(sample: typeof pairs) {
    const arm = (key: "test" | "match") => ({
      before: sum(sample.map(p => p[key].baseline)), after: sum(sample.map(p => after.get(p[key].game)!)),
    });
    const treatment = arm("test"), control = arm("match");
    function delta(key: "clicks" | "actionRate") {
      const a = treatment.before[key], b = treatment.after[key], c = control.before[key], d = control.after[key];
      return a && b !== null && c && d ? (b/a)/(d/c)-1 : null;
    }
    return { treatment, control, clicks: delta("clicks"), actionRate: delta("actionRate") };
  }
  const overall = score(pairs);
  // Deterministic paired bootstrap. Keep treatment and control together in each draw.
  let seed = 17;
  const draws = Array.from({length: 2000}, () => score(pairs.map(() => {
    seed = seed * 16807 % 2147483647;
    return pairs[Math.floor(seed/2147483647 * pairs.length)];
  })));
  function interval(key: "clicks" | "actionRate") {
    const values = draws.map(r => r[key]).filter((n): n is number => n !== null).sort((a,b) => a-b);
    return values.length < 1900 ? null : [values[Math.floor(.025*values.length)],values[Math.floor(.975*values.length)]];
  }
  const clicks = interval("clicks"), actions = interval("actionRate");
  const poorPerformance = o.p75 && (o.p75.lcpMs > 2500 || o.p75.inpMs > 200 || o.p75.cls > .1);
  const decision = o.criticalErrors || !o.canonicalsPassed || !o.tasksPassed ? "pause" :
    poorPerformance || (overall.actionRate !== null && overall.actionRate < -.05) ? "investigate" :
    o.hoursSinceWave < 72 || o.days < 3 ? "monitor" : o.wave < 24 ? "review next wave" :
    o.days < 42 || !clicks || !actions || clicks[0] <= 0 || actions[0] < -.05 ? "extend or revise" :
    (overall.clicks ?? 0) >= .10 && overall.treatment.after.installs !== null && o.p75 ? "review for expansion" : "investigate";
  return { decision, overall, days: o.days, baselineDays: plan.days, annotations: o.annotations, p75: o.p75,
    paired95: { clicks, actions }, segments: segments.flatMap(segment => {
      const group = pairs.filter(p => p.test.segment === segment);
      return group.length ? [{segment, ...score(group)}] : [];
    }) };
}
