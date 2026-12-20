import { z } from "zod";

const count = z.number().int().nonnegative();
const path = z.string().regex(/^\/(?!\/)[a-zA-Z0-9_/?=.-]+$/);
const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,149}$/);
const page = z.object({ url: path });
const auditSchema = z.object({
  source: z.enum(["database","fixtures","snapshot"]),
  redirects: z.array(z.object({ from: path, target: path })),
  rows: z.array(page.extend({
    game: slug, aliases: z.array(path), guides: z.array(path), editionPages: z.array(page),
    modPages: z.array(page.extend({ held: z.boolean() })), comparison: z.boolean(), mods: count,
    modCompatibility: count, requirements: z.boolean(), multiplayer: z.boolean(), controls: z.array(z.unknown()),
    saveLocations: z.boolean(), compatibilitySetup: z.boolean(), recentSourceCheck: z.boolean(),
    missingEditionLinks: count, modHolds: count, approvedTopics: z.array(z.string()).optional(),
  })),
});
const searchRow = z.object({ page: z.string(), query: z.string().trim().min(1), clicks: count, impressions: count,
  position: z.number().positive() }).strict().refine(r => r.clicks <= r.impressions);
const outcome = z.object({ game: slug, entrances: count, actions: count, installs: count.nullable(),
  eligibleResponses: count, citations: count, referralSessions: count,
}).strict().refine(r => r.actions <= r.entrances && r.citations <= r.eligibleResponses);
const performanceSchema = z.object({
  start: z.iso.date(), end: z.iso.date(), search: z.array(searchRow), outcomes: z.array(outcome),
  publishedGuides: z.array(path).optional(),
  indexing: z.array(z.object({ page: z.string(), status: z.enum(["indexed","excluded","duplicate","error"]) }).strict()),
}).strict().refine(r => r.start < r.end && new Set(r.outcomes.map(o => o.game)).size === r.outcomes.length);
const intents = [
  ["saves", /\b(save[sd]?|backup|restore|progress)\b/i],
  ["fixes", /\b(crash\w*|fix\w*|error|black screen|won.t launch)\b/i],
  ["mods", /\b(mods?|modding|load order|dependencies|conflicts?)\b/i],
  ["requirements", /\b(specs|requirements|performance|fps|ram|gpu|run on)\b/i],
  ["controls", /\b(controls?|gamepad|controller|bindings?|keybinds?)\b/i],
  ["multiplayer", /\b(multiplayer|online|co.?op|friends|host|server)\b/i],
  ["editions", /\b(edition\w*|versions?|original|remaster\w*|difference|compare)\b/i],
  ["install", /\b(install\w*|download\w*)\b/i],
] as const;

function pathname(value: string, origin: string) {
  try {
    const url = new URL(value, origin);
    if (url.origin === new URL(origin).origin) return url.pathname.replace(/\/$/, "");
  } catch { /* Count malformed or third-party URLs as unmapped. */ }
  return "";
}

export function discoveryReport(inventory: unknown, raw: unknown, origin: string) {
  const audit = auditSchema.parse(inventory);
  const data = performanceSchema.parse(raw);
  const lookup = new Map<string,string>();
  const metrics = new Map(data.outcomes.map(r => [r.game,r]));
  const rows = audit.rows.map(r => {
    const canonical = new Set([r.url, ...r.editionPages.map(p => p.url), ...r.modPages.filter(m => !m.held).map(m => m.url),
      ...r.guides.filter(p => !p.includes("?")), ...(data.publishedGuides ?? []).filter(p => p.startsWith(r.url + "/") &&
        /\/(editions|mods|fixes|requirements|saves)$/.test(p))]);
    for (const url of [...canonical, ...r.aliases, ...r.modPages.map(m => m.url)]) lookup.set(url, r.game);
    const available: Record<string,boolean> = {
      saves: r.saveLocations, fixes: r.compatibilitySetup, mods: !!r.modCompatibility, requirements: r.requirements,
      controls: !!r.controls.length, multiplayer: r.multiplayer, editions: r.comparison,
      install: r.guides.includes(r.url + "/install"),
    };
    const issues = [r.modHolds && "Mod source hold", r.missingEditionLinks && "Missing edition",
      !r.recentSourceCheck && "No recent positive source check"].filter(Boolean);
    return { game: r.game, canonical, available, issues, metrics: metrics.get(r.game),
      clicks: 0, impressions: 0, queries: new Set<string>(), demand: new Map<string,number>(),
      indexed: 0, indexingIssues: [] as string[], bands: [0,0,0].map(() => ({ clicks:0, impressions:0 })) };
  });
  const byGame = new Map(rows.map(r => [r.game,r]));
  for (const alias of audit.redirects) {
    const target = lookup.get(alias.target);
    if (target) lookup.set(alias.from,target);
  }
  let unmapped = 0;
  for (const r of data.search) {
    const q = r.query.toLowerCase();
    if (/play[\s-]*bound/.test(q)) continue;
    const result = byGame.get(lookup.get(pathname(r.page,origin)) ?? "");
    if (!result) { unmapped++; continue; }
    result.queries.add(q);
    result.clicks += r.clicks;
    result.impressions += r.impressions;
    const band = result.bands[r.position <= 3 ? 0 : r.position <= 10 ? 1 : 2];
    band.clicks += r.clicks;
    band.impressions += r.impressions;
    const intent = intents.find(([,re]) => re.test(q))?.[0];
    if (intent) result.demand.set(intent,(result.demand.get(intent) ?? 0) + r.impressions);
  }
  const statuses = new Map(data.indexing.map(r => [pathname(r.page,origin), r.status]));
  return { source: audit.source, start: data.start, end: data.end, unmapped, families: rows.map(row => {
    for (const url of row.canonical) {
      const status = statuses.get(url);
      if (status === "indexed") row.indexed++;
      else row.indexingIssues.push([url,status ?? "unknown"].join(" · "));
    }
    const opportunities = [...row.demand].filter(([topic]) => !row.canonical.has("/games/" + row.game + "/" + topic) &&
      !(topic === "multiplayer" && row.available.multiplayer)).map(([topic, impressions]) => ({
      topic, impressions, action: row.available[topic] ? "Review for guide" : "Gather evidence",
    })).sort((a,b) => b.impressions-a.impressions);
    return { game: row.game, clicks: row.clicks, impressions: row.impressions, queryCount: row.queries.size, bands: row.bands,
      indexed: row.indexed, eligible: row.canonical.size, indexingIssues: row.indexingIssues, issues: row.issues, opportunities,
      metrics: row.metrics };
  }).sort((a,b) => (b.opportunities[0]?.impressions ?? 0) - (a.opportunities[0]?.impressions ?? 0) || b.impressions-a.impressions) };
}
