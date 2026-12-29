/**
 * Queue, claim and finish Game integrator runs, and the writes a run makes.
 * The admin routes and the signed Nucleas endpoint both go through here.
 */
import { draftLayout, prepareMediaPatch, type DraftMedia } from "../artwork/intake";
import { randomUUID } from "node:crypto";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import IntegrationRun from "@/lib/models/IntegrationRun";
import { ensureDeveloperExists } from "@/lib/developers";
import { ensureDerivedGameFields } from "@/lib/enrich";
import { gamePayloadSchema, slugifyTitle, withDefaultArt, withDefaultLauncherInstall } from "@/lib/gamePayload";
import { normalizeStatus, withSyncedPublished, type CatalogStatus } from "@/lib/catalogStatus";
import { importGameFromUrl } from "@/lib/gameImport.server";
import { revalidateCatalog } from "@/lib/revalidateCatalog";
import { invalidateCatalogIntegrations } from "./overlay";
import {
  applySet,
  leaseHeld,
  statusAfterRun,
  writeRefusal,
  type ApplyInput,
} from "./pipeline";
import type { z } from "zod";
import type { completeInputSchema, createInputSchema } from "./pipeline";

export const RUN_LEASE_SECONDS = 20 * 60;
export const MAX_RUN_ATTEMPTS = 3;

export class RunError extends Error {
  constructor(message: string, public status = 400, public reviewSlug?: string) {
    super(message);
  }
}

export type RunRecord = {
  id: string;
  slug: string | null;
  sourceUrl: string | null;
  state: string;
  attempts: number;
  costMicros: number;
  budgetMicros: number;
  summary: string;
  error: string | null;
  candidates: { kind: string; title: string; url: string; why: string; sources: string[] }[];
  logs: { at: string; stage: string; message: string }[];
  createdAt: string;
  finishedAt: string | null;
};

type Doc = Record<string, unknown>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? new Date(String(v)).toISOString() : null);

export function runRecord(doc: Doc): RunRecord {
  return {
    id: String(doc._id),
    slug: (doc.slug as string | null) ?? null,
    sourceUrl: (doc.sourceUrl as string | null) ?? null,
    state: String(doc.state),
    attempts: Number(doc.attempts ?? 0),
    costMicros: Number(doc.costMicros ?? 0),
    budgetMicros: Number(doc.budgetMicros ?? 5_000_000),
    summary: String(doc.summary ?? ""),
    error: (doc.error as string | null) ?? null,
    candidates: ((doc.candidates as RunRecord["candidates"]) ?? []).map((c) => ({ ...c, sources: c.sources ?? [] })),
    logs: ((doc.logs as { at: Date; stage: string; message: string }[]) ?? []).map((l) => ({
      at: iso(l.at) ?? "",
      stage: l.stage,
      message: l.message,
    })),
    createdAt: iso(doc.createdAt) ?? "",
    finishedAt: iso(doc.finishedAt),
  };
}

const log = (stage: string, message: string) => ({ at: new Date(), stage, message: message.slice(0, 1000) });

async function activeRunFor(slug: string) {
  return IntegrationRun.findOne({ slug, state: { $in: ["queued", "running"] } }).lean<Doc>();
}

/** Queue a run for a game already in the catalog (not published). */
export async function queueRunForGame(slug: string, requestedBy: string | null): Promise<RunRecord> {
  await dbConnect();
  const game = await CatalogGame.findOne({ slug }, { slug: 1, status: 1, published: 1 }).lean<Doc>();
  if (!game) throw new RunError("Game not found", 404);
  const refusal = writeRefusal(normalizeStatus(game as { status?: unknown; published?: unknown }));
  if (refusal) throw new RunError(refusal, 409);
  const active = await activeRunFor(slug);
  if (active) return runRecord(active);
  const run = await IntegrationRun.create({ slug, requestedBy, logs: [log("queued", "Queued from the admin")] });
  return runRecord(run.toObject());
}

/**
 * Add a game by URL: prefill a draft from the page (Steam, GitHub, Epic or a
 * website) and queue a run. If the prefill is not complete enough to save, the
 * run is queued with the URL alone and Nucleas creates the game.
 */
export async function queueRunFromUrl(url: string, requestedBy: string | null): Promise<RunRecord> {
  await dbConnect();
  // Resolve immutable store identities before doing network or enrichment work.
  const link = new URL(url);
  const steam = ["store.steampowered.com", "steamcommunity.com"].includes(link.hostname)
    && link.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1];
  const repo = link.hostname === "github.com" && link.pathname.match(/^\/([\w.-]+\/[\w.-]+)(?:\/|$)/)?.[1]?.replace(/\.git$/, "");
  const filter = steam ? { steamAppId: steam } : repo ? { githubRepo: repo } : { website: url };
  const matches = await CatalogGame.find(filter).select("slug status published").limit(2).lean<Doc[]>();
  if (matches.length > 1) throw new RunError("Multiple games match this link. Open the intended game on Status.", 409);
  if (matches.length) {
    const found = String(matches[0].slug);
    if (normalizeStatus(matches[0]) === "published") throw new RunError("Already published", 409, found);
    return queueRunForGame(found, requestedBy);
  }
  if (repo || steam) {
    const project = repo ? { "links.github": "https://github.com/" + repo } :
      { $or: [{ "installConfig.steam.appId": steam }, { "links.website": { $regex: "^https://store\\.steampowered\\.com/app/" + steam + "(/|$)" } }] };
    const edition = await Edition.findOne({ ...project, suppressesSeed: { $ne: true } }).select("gameSlug").lean<Doc>();
    if (edition) throw new RunError("Already listed as an edition", 409, String(edition.gameSlug));
  }
  const pending = await IntegrationRun.findOne({ sourceUrl: url, state: { $in: ["queued", "running"] } }).lean<Doc>();
  if (pending) return runRecord(pending);
  let slug: string | null = null;
  let note = "Queued from a URL; Nucleas will create the game";
  try {
    const { draft } = await importGameFromUrl(url);
    const candidate = draft.slug || slugifyTitle(draft.title);
    const existing = candidate ? await CatalogGame.findOne({ slug: candidate }, { slug: 1, status: 1, published: 1, steamAppId: 1, githubRepo: 1, website: 1 }).lean<Doc>() : null;
    if (existing) {
      const status = normalizeStatus(existing as { status?: unknown; published?: unknown });
      if (status === "published") throw new RunError("Already published", 409, candidate);
      if (steam || repo || existing.website !== draft.website) {
        throw new RunError("The title matches a different source. Check the existing game on Status.", 409, candidate);
      }
      return queueRunForGame(candidate, requestedBy);
    }
    const parsed = gamePayloadSchema.safeParse({ ...draft, slug: candidate, status: "draft", published: false });
    if (parsed.success) {
      const body = withSyncedPublished(ensureDerivedGameFields(withDefaultLauncherInstall(withDefaultArt(parsed.data))));
      const dev = await ensureDeveloperExists(body.developerSlug, body.developerName);
      await CatalogGame.create({
        ...body,
        mediaLayout: draftLayout(body),
        status: "draft",
        published: false,
        publishedAt: null,
        developerSlug: dev.slug,
        developerName: dev.name,
        steamAppId: body.steamAppId || null,
        githubRepo: body.githubRepo || null,
        coverImage: body.coverImage || null,
        launcherInstall: body.launcherInstall || null,
        managedBy: "admin",
        adminUpdatedAt: new Date(),
      });
      slug = candidate;
      note = `Draft ${candidate} created from the URL`;
      revalidateCatalog([candidate]);
    } else {
      note = `Prefill incomplete (${parsed.error.issues[0]?.path.join(".")}); Nucleas will create the game`;
    }
  } catch (error) {
    if (error instanceof RunError) throw error;
    note = `Prefill failed (${error instanceof Error ? error.message : "unknown"}); Nucleas will create the game`;
  }
  const run = await IntegrationRun.create({ slug, sourceUrl: url, requestedBy, logs: [log("queued", note)] });
  return runRecord(run.toObject());
}

export async function listRuns(opts: { slug?: string; limit?: number } = {}): Promise<RunRecord[]> {
  await dbConnect();
  const docs = await IntegrationRun.find(opts.slug ? { slug: opts.slug } : {})
    .sort({ createdAt: -1 })
    .limit(opts.limit ?? 50)
    .lean<Doc[]>();
  return docs.map(runRecord);
}

export async function cancelRun(id: string): Promise<RunRecord | null> {
  await dbConnect();
  const doc = await IntegrationRun.findOneAndUpdate(
    { _id: id, state: { $in: ["queued", "running"] } },
    { $set: { state: "cancelled", finishedAt: new Date(), leaseId: null }, $push: { logs: log("cancelled", "Cancelled from the admin") } },
    { returnDocument: "after" }
  ).lean<Doc>();
  return doc ? runRecord(doc) : null;
}

/** Fail runs whose lease ran out too many times. */
async function sweepExpired(now: Date) {
  await IntegrationRun.updateMany(
    { state: "running", leaseUntil: { $lt: now }, attempts: { $gte: MAX_RUN_ATTEMPTS } },
    {
      $set: { state: "failed", finishedAt: now, leaseId: null, error: "The run stopped responding three times" },
      $push: { logs: log("failed", "Lease expired after the last attempt") },
    }
  );
}

/** Nucleas claims the oldest queued run (or one whose lease expired). */
export async function claimNextRun(now = new Date()): Promise<{ run: RunRecord; leaseId: string } | null> {
  await dbConnect();
  await sweepExpired(now);
  const leaseId = randomUUID();
  const doc = await IntegrationRun.findOneAndUpdate(
    {
      $or: [
        { state: "queued" },
        { state: "running", leaseUntil: { $lt: now }, attempts: { $lt: MAX_RUN_ATTEMPTS } },
      ],
    },
    {
      $set: { state: "running", leaseId, leaseUntil: new Date(now.getTime() + RUN_LEASE_SECONDS * 1000), startedAt: now },
      $inc: { attempts: 1 },
      $push: { logs: log("claimed", "Nucleas started the run") },
    },
    { sort: { createdAt: 1 }, returnDocument: "after" }
  ).lean<Doc>();
  return doc ? { run: runRecord(doc), leaseId } : null;
}

async function heldRun(leaseId: string, now: Date) {
  const run = await IntegrationRun.findOne({ leaseId }).lean<Doc>();
  if (!run || !leaseHeld(run as { state?: string; leaseId?: string; leaseUntil?: Date }, leaseId, now)) {
    throw new RunError("This run no longer holds its lease", 409);
  }
  return run;
}

/** Extend the lease while the run is still working. */
async function touch(leaseId: string, now: Date, entry?: ReturnType<typeof log>, extra: Record<string, unknown> = {}) {
  await IntegrationRun.updateOne(
    { leaseId, state: "running" },
    {
      $set: { leaseUntil: new Date(now.getTime() + RUN_LEASE_SECONDS * 1000), ...extra },
      ...(entry ? { $push: { logs: { $each: [entry], $slice: -200 } } } : {}),
    }
  );
}

/** The run's first write when it has no game yet: create the draft. */
export async function createGameForRun(input: z.infer<typeof createInputSchema>, now = new Date()) {
  await dbConnect();
  const run = await heldRun(input.leaseId, now);
  if (run.slug) throw new RunError(`This run already has a game (${run.slug})`, 409);
  if (await CatalogGame.exists({ slug: input.slug })) throw new RunError("Slug already exists", 409);
  const parsed = gamePayloadSchema.parse({ ...input.fields, slug: input.slug, status: "draft", published: false });
  const body = withSyncedPublished(ensureDerivedGameFields(withDefaultLauncherInstall(withDefaultArt(parsed))));
  const dev = await ensureDeveloperExists(body.developerSlug, body.developerName);
  await CatalogGame.create({
    ...body,
    mediaLayout: draftLayout(body),
    status: "draft",
    published: false,
    publishedAt: null,
    developerSlug: dev.slug,
    developerName: dev.name,
    steamAppId: body.steamAppId || null,
    githubRepo: body.githubRepo || null,
    coverImage: body.coverImage || null,
    launcherInstall: body.launcherInstall || null,
    managedBy: "admin",
    adminUpdatedAt: now,
  });
  await touch(input.leaseId, now, log("basics", `Created draft ${input.slug}`), { slug: input.slug });
  revalidateCatalog([input.slug]);
  return { slug: input.slug };
}

/** Write one or more step results to the run's game. */
export async function applyToRun(input: ApplyInput, now = new Date()) {
  await dbConnect();
  const run = await heldRun(input.leaseId, now);
  if (run.slug !== input.slug) throw new RunError("This run is for a different game", 409);
  const game = await CatalogGame.findOne({ slug: input.slug }, {
    status: 1, published: 1, integrations: 1, title: 1, steamAppId: 1,
    coverImage: 1, screenshots: 1, videos: 1, mediaLayout: 1,
  }).lean<Doc & DraftMedia>();
  if (!game) throw new RunError("Game not found", 404);
  const refusal = writeRefusal(normalizeStatus(game as { status?: unknown; published?: unknown }));
  if (refusal) throw new RunError(refusal, 409);

  const set = applySet(input, now);
  const media = ["screenshots", "videos", "coverImage"].some(key => Object.hasOwn(set, key));
  if (media) prepareMediaPatch(game, set);
  if (Object.keys(set).some(key => key !== "adminUpdatedAt")) {
    if (!game.integrations || typeof game.integrations !== "object") {
      // Dotted writes below need the parent object to exist.
      await CatalogGame.updateOne({ slug: input.slug, integrations: { $in: [null, undefined] } }, { $set: { integrations: {} } });
    }
    if (Object.keys(set).some((k) => k.startsWith("integrations.status.")) && !(game.integrations as Doc | undefined)?.status) {
      await CatalogGame.updateOne({ slug: input.slug, "integrations.status": { $exists: false } }, { $set: { "integrations.status": {} } });
    }
    // Never let a pipeline write touch a game that became published meanwhile.
    const result = await CatalogGame.updateOne({
      slug: input.slug, status: { $ne: "published" }, published: { $ne: true },
      ...(media && { coverImage: game.coverImage ?? null, videos: game.videos ?? null,
        screenshots: game.screenshots ?? null, mediaLayout: game.mediaLayout ?? null,
        steamAppId: game.steamAppId ?? null, title: game.title }),
    }, { $set: set });
    if (!result.matchedCount) throw new RunError("The game changed while the run was working. Reload before retrying.", 409);
    invalidateCatalogIntegrations();
    revalidateCatalog([input.slug]);
  }
  const extra: Record<string, unknown> = {};
  if (input.candidates?.length) extra.candidates = input.candidates;
  const systems = Object.keys(input.steps ?? {});
  const message = input.log ?? (systems.length ? `Wrote ${systems.join(", ")}` : "Updated fields");
  await touch(input.leaseId, now, log("apply", message), extra);
  return { slug: input.slug, written: Object.keys(set).filter((k) => k !== "adminUpdatedAt") };
}

/** Finish the run: move the game to testing (never published) and record spend. */
export async function completeRun(input: z.infer<typeof completeInputSchema>, now = new Date()) {
  await dbConnect();
  const run = await heldRun(input.leaseId, now);
  let status: CatalogStatus | null = null;
  const slug = (run.slug as string | null) ?? input.slug;
  if (slug && input.outcome === "done") {
    const game = await CatalogGame.findOne({ slug }, { status: 1, published: 1, title: 1, steamAppId: 1,
      coverImage: 1, screenshots: 1, mediaLayout: 1 }).lean<Doc & DraftMedia>();
    if (game) {
      const current = normalizeStatus(game as { status?: unknown; published?: unknown });
      const next = statusAfterRun(current);
      const layout = !game.mediaLayout && next === "testing" && current !== "published" ? draftLayout(game) : undefined;
      if (next !== current || layout) {
        const moved = await CatalogGame.updateOne(
          { slug, status: current, published: { $ne: true },
            ...(layout && { title: game.title, steamAppId: game.steamAppId, mediaLayout: null,
              screenshots: game.screenshots, coverImage: game.coverImage ?? null }) },
          { $set: { status: next, published: false, adminUpdatedAt: now, ...(layout && { mediaLayout: layout }) } }
        );
        if (!moved.matchedCount) throw new RunError("Game changed while finishing integration. Reload and retry.", 409);
        revalidateCatalog([slug]);
      }
      status = next;
    }
  }
  const doc = await IntegrationRun.findOneAndUpdate(
    { leaseId: input.leaseId, state: "running" },
    {
      $set: {
        state: input.outcome,
        finishedAt: now,
        leaseId: null,
        leaseUntil: null,
        costMicros: input.costMicros,
        summary: input.summary,
        error: input.outcome === "failed" ? input.error ?? "The run failed" : null,
        ...(slug ? { slug } : {}),
      },
      $push: { logs: log(input.outcome, input.outcome === "done" ? `Finished; game is ${status ?? "unchanged"}` : input.error ?? "Failed") },
    },
    { returnDocument: "after" }
  ).lean<Doc>();
  return { run: doc ? runRecord(doc) : null, status };
}

/** Extend the lease and add a log line, for long steps. */
export async function heartbeatRun(leaseId: string, message: string, costMicros: number, now = new Date()) {
  await dbConnect();
  await heldRun(leaseId, now);
  await touch(leaseId, now, log("progress", message), { costMicros });
  return { ok: true };
}

/** Runs finished in the last week, for the admin inbox. */
export async function recentRunCounts(days = 7): Promise<{ done: number; failed: number }> {
  await dbConnect();
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const [done, failed] = await Promise.all([
    IntegrationRun.countDocuments({ state: "done", finishedAt: { $gte: since } }),
    IntegrationRun.countDocuments({ state: "failed", finishedAt: { $gte: since } }),
  ]);
  return { done, failed };
}

/**
 * A server recipe for this game merged (Nucleas Building, auto-confirmed):
 * clear the pending note so PlayBound offers hosting. Not for published games,
 * which change through the editor or a catalog wave.
 */
export async function markServerReady(slug: string, evidence: string, now = new Date()) {
  await dbConnect();
  const game = await CatalogGame.findOne({ slug }, { status: 1, published: 1, integrations: 1 }).lean<Doc>();
  if (!game) throw new RunError("Game not found", 404);
  const refusal = writeRefusal(normalizeStatus(game as { status?: unknown; published?: unknown }));
  if (refusal) throw new RunError(refusal, 409);
  const integrations = (game.integrations ?? {}) as { dedicatedServer?: unknown; status?: unknown };
  if (!integrations.dedicatedServer) throw new RunError("The game has no dedicated server wiring", 409);
  const result = await CatalogGame.updateOne(
    { slug, status: { $ne: "published" }, published: { $ne: true } },
    {
      $unset: { "integrations.dedicatedServerPending": "" },
      $set: {
        ...(integrations.status ? {} : { "integrations.status": {} }),
        adminUpdatedAt: now,
      },
    }
  );
  if (!result.matchedCount) throw new RunError("The game was published meanwhile", 409);
  await CatalogGame.updateOne(
    { slug },
    { $set: { "integrations.status.dedicatedServer": { status: "live", detail: "Server recipe merged", evidence: evidence.slice(0, 2000), checkedAt: now.toISOString() } } }
  );
  invalidateCatalogIntegrations();
  revalidateCatalog([slug]);
  return { slug, ready: true };
}
