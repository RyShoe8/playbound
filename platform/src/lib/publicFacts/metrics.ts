import { z } from "zod";

const day = 86400000;
const floor = 50;
const opaque = z.string().regex(/^[a-zA-Z0-9_-]{12,80}$/);
const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,149}$/);
const buildId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$/);
const performance = z.object({
  build: buildId, platform: z.enum(["Windows","Linux","macOS"]),
  gpuClass: z.enum(["entry","low","mid","high","enthusiast"]),
  resolution: z.enum(["720p","1080p","1440p","2160p"]), preset: z.enum(["low","medium","high","ultra"]),
  sampleSeconds: z.literal(120), frames: z.number().int().positive().max(120000),
}).strict();
const fields = { game: slug, installation: opaque, consent: z.boolean(), at: z.iso.datetime(), id: opaque };
export const row = z.discriminatedUnion("kind", [
  z.object({ ...fields, kind: z.literal("start"), retry: z.boolean() }).strict(),
  z.object({ ...fields, kind: z.enum(["failure", "cancelled"]) }).strict(),
  z.object({ ...fields, kind: z.literal("success"), installedBytes: z.number().int().positive().optional(),
    build: buildId.optional(), platform: z.enum(["Windows","Linux","macOS"]).optional(), edition: slug.optional() }).strict(),
  z.object({ ...fields, kind: z.literal("session"), seconds: z.number().int().positive().max(86400),
    performance: performance.optional(), controllerUsed: z.boolean().optional(), baseOwned: z.boolean().optional(),
    edition: slug.optional(), publicMultiplayer: z.boolean(), mods: z.array(slug).max(100) }).strict(),
]);
type Event = z.infer<typeof row>;
const count = z.number().int().min(floor);
const duration = z.object({ n: count, median: z.number().positive(), p90: z.number().positive() }).strict()
  .refine(v => v.median <= v.p90 && v.p90 <= 30 * 86400);
const outcomes = ["success", "failure", "cancelled", "unknown"] as const;
const safeCount = z.union([z.literal(0), count]);
const summary = z.object({
  game: slug, end: z.iso.date(),
  installs: z.object({ success: safeCount, failure: safeCount, cancelled: safeCount, unknown: safeCount,
    completedSeconds: duration.optional() }).strict().refine(v => outcomes.some(o => v[o]) &&
      (!v.completedSeconds || v.success === v.completedSeconds.n)).optional(),
  sessions: duration.optional(),
  footprint: z.object({ build: buildId, edition: slug, platform: z.enum(["Windows","Linux","macOS"]), n: count,
    medianMiB: z.number().positive(), p90MiB: z.number().positive() }).strict().refine(v => v.p90MiB >= v.medianMiB).optional(),
}).strict();

// Publication uses one initial attempt and one completed session per installation.
// Internal diagnostics are never accepted in the release document.
export function measure(raw: unknown[], game: string, end: string) {
  slug.parse(game);
  const until = Date.parse(z.iso.date().parse(end));
  const eligible = raw.map(v => row.parse(v)).filter(e => e.game === game &&
    Date.parse(e.at) < until && Date.parse(e.at) >= until - 30 * day);
  const excluded = new Set(eligible.filter(e => !e.consent).map(e => e.installation));
  const events = eligible.filter(e => !excluded.has(e.installation)).sort((a,b) => Date.parse(a.at)-Date.parse(b.at));
  const attempts = new Map<string, Event[]>();
  const sessions = new Map<string, Extract<Event, {kind:"session"}>>();
  for (const event of events) {
    const key = event.installation + "/" + event.id;
    if (event.kind === "session") sessions.set(key, event);
    else {
      const group = attempts.get(key) ?? [];
      if (!group.some(e => e.kind === event.kind && e.at === event.at)) group.push(event);
      attempts.set(key, group);
    }
  }
  const totals = { success: 0, failure: 0, cancelled: 0, unknown: 0 };
  const first = new Set<string>();
  let retries = 0, unmatched = 0;
  const times: number[] = [];
  const sizes = new Map<string, number[]>();
  const sizeGroups = new Map<string, { edition: string; platform: "Windows" | "Linux" | "macOS"; build: string }>();
  for (const group of attempts.values()) {
    const [start, finish] = group;
    if (start.kind !== "start") { unmatched++; continue; }
    if (start.retry || first.has(start.installation)) { retries++; continue; }
    first.add(start.installation);
    if (group.length !== 2 || finish.kind === "start" || finish.kind === "session" ||
        Date.parse(finish.at) <= Date.parse(start.at)) { totals.unknown++; continue; }
    totals[finish.kind]++;
    if (finish.kind === "success") {
      times.push((Date.parse(finish.at)-Date.parse(start.at))/1000);
      const { installedBytes, build, platform, edition } = finish;
      if (installedBytes && build && platform && edition) {
        const key = [edition,platform,build].join("/");
        if (!sizes.has(key)) sizes.set(key,[]);
        sizes.get(key)!.push(installedBytes / 1048576);
        sizeGroups.set(key, { edition, platform, build });
      }
    }
  }
  function stats(values: number[]) {
    if (values.length < floor) return;
    values.sort((a,b) => a-b);
    return { n: values.length, median: (values[Math.floor((values.length-1)/2)] + values[Math.floor(values.length/2)])/2,
      p90: values[Math.ceil(values.length * .9)-1] };
  }
  const players = new Map<string, number>();
  const groups = new Map<string, Set<string>>();
  const owners = new Set<string>();
  const ownedMods = new Map<string, Set<string>>();
  const inputs = new Map<string,boolean>();
  const samples = new Map<string, Map<string,number>>();
  const sampled = new Set<string>();
  for (const session of sessions.values()) {
    const { installation, seconds, edition, mods, publicMultiplayer } = session;
    if (session.baseOwned === true) {
      owners.add(installation);
      for (const mod of mods) {
        if (!ownedMods.has(mod)) ownedMods.set(mod,new Set());
        ownedMods.get(mod)!.add(installation);
      }
    }
    if (session.controllerUsed !== undefined && !inputs.has(installation))
      inputs.set(installation,session.controllerUsed);
    if (session.performance && edition && seconds >= 120 && !sampled.has(installation)) {
      sampled.add(installation);
      const p = session.performance;
      const key = [edition,p.build,p.platform,p.gpuClass,p.resolution,p.preset].join("/");
      if (!samples.has(key)) samples.set(key, new Map());
      samples.get(key)!.set(installation,p.frames/p.sampleSeconds);
    }
    if (!players.has(installation)) players.set(installation, seconds);
    const keys = mods.map(m => "mod/" + m);
    if (edition) keys.push("edition/" + edition);
    if (publicMultiplayer) keys.push("publicUTC/" + Math.floor(new Date(session.at).getUTCHours()/6)*6);
    for (const key of keys) {
      if (!groups.has(key)) groups.set(key, new Set());
      groups.get(key)!.add(installation);
    }
  }
  const adoption = [...groups].flatMap(([group, set]) => set.size >= floor && players.size-set.size >= floor
    ? [{ group, installations: set.size, observedPlayers: players.size }] : []);
  const controllers = [...inputs.values()].filter(Boolean).length;
  const controllerUse = controllers >= floor && inputs.size - controllers >= floor ?
    { controllers, measured: inputs.size } : undefined;
  const measuredAdoption = [...ownedMods].flatMap(([mod, users]) => users.size >= floor && owners.size-users.size >= floor
    ? [{ mod, using: users.size, measuredOwners: owners.size }] : []);
  const hardware = [...samples].flatMap(([group,records]) => records.size >= 100 &&
    (sampled.size === records.size || sampled.size-records.size >= 100)
    ? [{ group, fps: stats([...records.values()]) }] : []);
  const installs = first.size >= floor && Object.values(totals).every(n => n === 0 || n >= floor)
    ? { ...totals, completedSeconds: stats(times) } : undefined;
  const footprints = [...sizes].flatMap(([key,values]) => {
    const distribution = stats(values);
    if (!distribution || (values.length !== totals.success && totals.success-values.length < floor)) return [];
    return [{ ...sizeGroups.get(key)!, n: distribution.n, medianMiB: Math.round(distribution.median*100)/100 || distribution.median,
      p90MiB: Math.round(distribution.p90*100)/100 || distribution.p90 }];
  });
  // Expose a single homogeneous sample. Mixed builds and incomplete coverage stay private.
  const footprint = installs && footprints.length === 1 && footprints[0].n === installs.success ? footprints[0] : undefined;
  return { internal: { retries, unmatched, attempts: first.size, totals, adoption, measuredAdoption, hardware, controllerUse, footprints },
    candidate: summary.parse({ game, end, installs, footprint, sessions: stats([...players.values()]) }) };
}

export function released(game: string, now: Date, payload = process.env.PLAYBOUND_APPROVED_METRICS) {
  if (!payload) return;
  try {
    const result = z.array(summary).parse(JSON.parse(payload)).filter(v => v.game === game);
    if (result.length !== 1) return;
    const value = result[0];
    const end = Date.parse(value.end);
    if (value.footprint && value.footprint.n !== value.installs?.success) return;
    if ((!value.installs && !value.sessions) || end > now.getTime() || now.getTime() - end >= 7 * day) return;
    return { ...value, start: new Date(end - 30 * day).toISOString().slice(0,10) };
  } catch { return; }
}
