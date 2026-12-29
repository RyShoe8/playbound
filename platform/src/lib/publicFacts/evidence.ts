import { z } from "zod";

export const topics = {
  recommendation: "Which version should I play?",
  editions: "Edition comparison",
  fixes: "Known issues and fixes",
  saves: "Save locations and recovery",
  requirements: "System requirements and performance",
  mods: "Mod compatibility and setup",
  dependencies: "What do I need to install first?",
  conflicts: "Conflicts and safe removal",
  multiplayer: "Playing together",
  ownership: "Do I need to own the original game?",
  release: "Release history",
  controls: "Controls and controller setup",
} as const;
export const kinds = {
  tested: "We tried it", documented: "From the developer",
  reported: "Reported by players", configured: "From the launcher settings", editorial: "Our take",
} as const;
export const guideTopics = ["editions", "fixes", "saves", "requirements", "mods"] as const;
export type Topic = keyof typeof topics;
export type GuideTopic = typeof guideTopics[number];
export function isGuideTopic(topic: string): topic is GuideTopic {
  return guideTopics.some(t => t === topic);
}

const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,149}$/);
const topic = z.enum(Object.keys(topics) as [Topic, ...Topic[]]);
const text = (max: number) => z.string().trim().min(1).max(max);
const publicText = (max: number) => text(max).refine(value =>
  !/(?:[a-z]:[\\/]|\/(?:home|Users)\/|\\\\|file:|https?:\/\/|[\r\n]|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i.test(value),
  "Use a single line without URLs, personal paths or email addresses. Put links in the source field.");
const url = z.string().trim().max(600).url().refine(value => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.search &&
      u.hostname.includes(".") && !u.hostname.endsWith(".local") && !/^[\d.]+$/.test(u.hostname);
  } catch { return false; }
}, "Use a public HTTPS source without query parameters or credentials.");
export const scopeSchema = z.object({
  game: slug, entity: z.enum(["game", "edition", "mod"]), target: slug, topic,
  platform: z.enum(["All", "Windows", "macOS", "Linux", "Android", "iOS"]),
}).strict().refine(s => s.entity !== "game" || s.target === s.game, "Game target must equal its parent.");
export type Scope = z.infer<typeof scopeSchema>;
export function evidenceKey(s: Scope) {
  return [s.game, s.entity, s.target, s.topic, s.platform].join(":");
}
export function subjectPath(s: Scope) {
  if (s.entity === "mod") return "/mods/" + s.target;
  const root = "/games/" + s.game;
  return s.entity === "edition" ? root + "/editions/" + s.target : root;
}

export const evidenceSchema = z.object({
  playSession: z.literal(true).optional(),
  distribution: publicText(90).optional(),
  answer: publicText(700), limitations: publicText(500), details: z.array(publicText(700)).max(12),
  source: url, sourceLabel: publicText(100), kind: z.enum(["tested", "documented", "reported", "configured", "editorial"]),
  version: z.union([z.literal(""),publicText(100)]), observed: z.iso.date(), expires: z.iso.date(),
  recommendedEdition: slug.optional(), guide: z.boolean(),
  audience: publicText(160).optional(),
  requires: z.array(slug).max(16).optional(),
  conflicts: z.array(slug).max(16).optional(),
  removal: publicText(500).optional(),
  baseVersion: publicText(80).optional(),
  archive: z.object({ name: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._ +()-]{0,149}$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/i).toLowerCase() }).strict().optional(),
  releases: z.array(z.object({ version: publicText(80), date: z.iso.date(), source: url }).strict()).min(1).max(12).optional(),
  restore: z.object({ excluded: publicText(400), result: publicText(400) }).strict().optional(),
}).strict();
export type Evidence = z.infer<typeof evidenceSchema>;
export type Review = Evidence & { author: string; submitted: string };
export type Live = Review & { reviewer: string; published: string; context?: string };
export type RecordState = {
  scope: Scope; revision: number; draft?: Review; live?: Live;
};
export const commandSchema = z.discriminatedUnion("action", [
  z.object({ scope: scopeSchema, revision: z.number().int().nonnegative(), action: z.literal("submit"), input: evidenceSchema }).strict(),
  z.object({ scope: scopeSchema, revision: z.number().int().positive(), action: z.enum(["approve", "reject", "retract"]), reason: text(300) }).strict(),
]);
export type Command = z.infer<typeof commandSchema>;
export type PublicEvidence = Evidence & { scope: Scope; published: string };

export function validDates(e: Evidence, now: Date) {
  const today = now.toISOString().slice(0, 10);
  return e.observed <= today && today < e.expires &&
    Date.parse(e.expires) - Date.parse(e.observed) <= 90 * 86400000;
}
export function checkEvidence(scope: Scope, e: Evidence, now: Date) {
  if (!validDates(e, now)) throw new Error("Check dates. Evidence must be current, with at most 90 days between observation and expiry.");
  if (e.kind === "tested" && (!e.version || scope.platform === "All")) throw new Error("A test needs its exact platform and build.");
  if (e.playSession && (e.kind !== "tested" || !e.distribution || scope.entity === "mod" || scope.topic === "release" || !e.details.length ||
      /^(latest|nightly|current|unknown)$/i.test(e.version))) {
    throw new Error("A play session requires a tested game or edition, its distribution, exact build and platform, and a description of the gameplay checked.");
  }
  if (e.distribution && !e.playSession) throw new Error("Only include a distribution with a gameplay session.");
  if (e.kind === "reported" && ["recommendation", "saves", "ownership", "fixes", "conflicts", "dependencies"].includes(scope.topic))
    throw new Error("These instructions require stronger evidence than a community report.");
  if (e.kind === "tested" && !e.details.length) throw new Error("Record the action and observed result.");
  if (e.restore && (scope.topic !== "saves" || e.kind !== "tested"))
    throw new Error("A restore result requires a tested save entry.");
  if (e.audience && scope.topic !== "recommendation") throw new Error("Use audience on recommendations only.");
  if (e.archive || e.releases) {
    if (scope.topic !== "release" || !["documented", "tested"].includes(e.kind))
      throw new Error("Release records require developer documentation or a direct test.");
    if (e.archive && (!e.version || scope.platform === "All")) throw new Error("Specify the exact build and platform for a file check.");
    if (e.releases && (new Set(e.releases.map(r => r.version)).size !== e.releases.length ||
        e.releases.some(r => r.date > e.observed))) throw new Error("Use unique published versions dated by the observation.");
  }
  const links = [...(e.requires ?? []), ...(e.conflicts ?? [])];
  if (links.length || e.removal || e.baseVersion || ["dependencies","conflicts"].includes(scope.topic)) {
    if (scope.entity !== "mod" || !["dependencies","conflicts"].includes(scope.topic) ||
        !e.version || !e.baseVersion || !["tested","documented"].includes(e.kind))
      throw new Error("Compatibility needs a mod, both builds and a documented or tested dependency or conflict topic.");
    if (links.includes(scope.target) || new Set(links).size !== links.length)
      throw new Error("Do not repeat a mod, conflict with a requirement or reference the subject itself.");
  }
  if (scope.topic === "recommendation") {
    if (scope.entity !== "game" || !e.recommendedEdition) throw new Error("Choose a public edition on a game recommendation.");
  } else if (e.recommendedEdition) throw new Error("Only recommendations may select an edition.");
  if (e.guide && (scope.entity !== "game" || scope.platform !== "All" || !isGuideTopic(scope.topic) ||
      e.kind === "reported" || new Set(e.details).size < 3)) {
    throw new Error("A dedicated guide needs a game-wide guide topic, a reviewed source and at least three distinct sections.");
  }
}

/** Compare-and-swap is also enforced by the DB write. A pending correction never replaces a live answer. */
export function transition(prior: RecordState | null, command: Command, actor: string, now: Date): RecordState {
  if (!actor || (prior?.revision ?? 0) !== command.revision ||
      (prior && evidenceKey(prior.scope) !== evidenceKey(command.scope))) throw new Error("Revision changed. Reload the queue.");
  const next = { ...prior, scope: command.scope, revision: command.revision + 1 };
  if (command.action === "submit") {
    checkEvidence(command.scope, command.input, now);
    next.draft = { ...command.input, author: actor, submitted: now.toISOString() };
  } else if (command.action === "retract") {
    if (!next.live) throw new Error("No published answer to retract.");
    delete next.live;
    delete next.draft;
  } else {
    if (!next.draft) throw new Error("No draft awaiting review.");
    if (command.action === "approve") {
      checkEvidence(command.scope, next.draft, now);
      if (actor === next.draft.author) throw new Error("A different administrator must approve this draft.");
      next.live = { ...next.draft, reviewer: actor, published: now.toISOString() };
    }
    delete next.draft;
  }
  return next;
}

/** Strip internal identities, workflow metadata and pending edits. Fail closed on invalid or expired records. */
export function publishedEvidence(state: RecordState, now: Date): PublicEvidence | undefined {
  if (!state.live?.reviewer || !state.live.author || state.live.reviewer === state.live.author) return;
  if (!z.iso.datetime().safeParse(state.live.published).success ||
      Date.parse(state.live.published) > now.getTime() || state.live.published.slice(0, 10) < state.live.observed) return;
  const scope = scopeSchema.safeParse(state.scope);
  const data = evidenceSchema.strip().safeParse(state.live);
  if (!scope.success || !data.success) return;
  try { checkEvidence(scope.data, data.data, now); } catch { return; }
  return { ...data.data, scope: scope.data, published: state.live.published };
}

/** Imports can only create a draft in a previously unused scope. Approval always stays independent. */
export function previewImport(value: unknown, now: Date) {
  const command = commandSchema.parse(value);
  if (command.action !== "submit" || command.revision !== 0) throw new Error("Only new drafts can be imported.");
  checkEvidence(command.scope, command.input, now);
  return command;
}
