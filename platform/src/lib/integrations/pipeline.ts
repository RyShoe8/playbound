/**
 * The Nucleas Game integrator's write contract.
 *
 * What a run may write, and the rules that keep it safe:
 * - Only games that are not published. A published game is changed through the
 *   admin editor or a catalog wave (platform/AGENTS.md), never by the pipeline.
 * - Status only moves forward to "testing". The pipeline never publishes.
 * - Fields are an allowlist; publication fields, ownership and slugs are not on it.
 * - Every write carries the run's lease id, so a late worker cannot overwrite a
 *   newer run.
 *
 * Pure functions only, so the rules are unit tested without a database.
 */
import { z } from "zod";
import { gamePayloadSchema } from "@/lib/gamePayload";
import { gameControlsSchema } from "@/lib/controls/schema";
import type { CatalogStatus } from "@/lib/catalogStatus";
import { catalogIntegrationsSchema, integrationStatusEntrySchema } from "./catalogConfig";
import { INTEGRATION_SYSTEMS } from "./types";

/** Fields the pipeline may set on a game. Everything else is refused. */
export const PIPELINE_FIELDS = [
  // basics
  "title",
  "tagline",
  "description",
  "developerSlug",
  "developerName",
  "genres",
  "tags",
  "aliases",
  "license",
  "releaseYear",
  "sizeMB",
  "platforms",
  "features",
  "maxPlayers",
  "launchMethods",
  "browserPlayable",
  "steamDeck",
  "website",
  "steamAppId",
  "androidStoreUrl",
  "iosStoreUrl",
  "githubRepo",
  "communityLinks",
  "access",
  // media
  "coverImage",
  "screenshots",
  "videos",
  // hardware
  "systemRequirements",
  "hardwareRequirements",
  // install + launch fixes (fixes live inside launcherInstall)
  "launcherInstall",
  // editorial
  "longDescription",
  "whyWePickedIt",
  "thatOneThing",
  "firstPlaySteps",
  "multiplayerGamingSteps",
  "faq",
  "bestFor",
  "notFor",
  "comparableTo",
  "qualityBar",
  "soundtrack",
] as const satisfies readonly (keyof typeof gamePayloadSchema.shape)[];

const pick = Object.fromEntries(PIPELINE_FIELDS.map((key) => [key, true])) as {
  [K in (typeof PIPELINE_FIELDS)[number]]: true;
};

const pipelineFieldsShape = gamePayloadSchema.pick(pick).partial().strict();
type PipelineFields = z.infer<typeof pipelineFieldsShape>;

/**
 * The allowlisted fields, keeping only the keys the caller sent. The game
 * schema has defaults (empty lists, false flags) that would otherwise wipe
 * fields a partial write never mentioned.
 */
export const pipelineFieldsSchema = z
  .record(z.string(), z.unknown())
  .transform((raw, ctx): PipelineFields => {
    const parsed = pipelineFieldsShape.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ ...issue, code: "custom", message: issue.message });
      return z.NEVER;
    }
    const sent = new Set(Object.keys(raw));
    return Object.fromEntries(Object.entries(parsed.data).filter(([key]) => sent.has(key))) as PipelineFields;
  });

const REQUIRED_FOR_CREATE = ["title", "tagline", "description", "developerSlug", "license", "releaseYear", "website"] as const;

/** Integration wiring the pipeline may set. `status` goes through `steps`. */
export const pipelineIntegrationsSchema = catalogIntegrationsSchema.omit({ status: true });

export const pipelineCandidateSchema = z
  .object({
    kind: z.enum(["edition", "mod"]),
    title: z.string().trim().min(1).max(200),
    url: z.string().trim().url().max(2000),
    why: z.string().trim().max(1000).default(""),
    sources: z.array(z.string().trim().url().max(2000)).max(10).default([]),
  })
  .strict();

export const applyInputSchema = z
  .object({
    slug: z.string().trim().min(1).max(120),
    leaseId: z.string().trim().min(8).max(80),
    fields: pipelineFieldsSchema.optional(),
    integrations: pipelineIntegrationsSchema.partial().optional(),
    /** Default bindings from a cited source; written with verified: false. */
    controls: gameControlsSchema.optional(),
    steps: z.partialRecord(z.enum(INTEGRATION_SYSTEMS), integrationStatusEntrySchema).optional(),
    candidates: z.array(pipelineCandidateSchema).max(40).optional(),
    log: z.string().trim().min(1).max(1000).optional(),
  })
  .strict();
export type ApplyInput = z.infer<typeof applyInputSchema>;

/** A new game, created by the run's first write when the run has no game yet. */
export const createInputSchema = z
  .object({
    leaseId: z.string().trim().min(8).max(80),
    slug: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    fields: pipelineFieldsSchema.superRefine((fields, ctx) => {
      for (const key of REQUIRED_FOR_CREATE) {
        if (fields[key] === undefined) ctx.addIssue({ code: "custom", message: `${key} is required to create a game`, path: [key] });
      }
    }),
  })
  .strict();

export const completeInputSchema = z
  .object({
    slug: z.string().trim().min(1).max(120).nullable(),
    leaseId: z.string().trim().min(8).max(80),
    outcome: z.enum(["done", "failed"]),
    costMicros: z.number().int().min(0).max(1_000_000_000),
    summary: z.string().trim().max(4000).default(""),
    error: z.string().trim().max(2000).optional(),
  })
  .strict();

/** Statuses a run may move a game out of, to testing. */
const BEFORE_TESTING: readonly CatalogStatus[] = ["draft", "watchlist"];

/** The status a game should have after a run finishes: testing, never published. */
export function statusAfterRun(current: CatalogStatus): CatalogStatus {
  return BEFORE_TESTING.includes(current) ? "testing" : current;
}

/** Why the pipeline must not write to this game, or null when it may. */
export function writeRefusal(current: CatalogStatus): string | null {
  if (current === "published") {
    return "Published games change through the admin editor or a catalog wave, not the pipeline";
  }
  return null;
}

/** The Mongo $set for an apply: dotted paths only, so other systems' data is untouched. */
export function applySet(input: ApplyInput, now: Date, today = now.toISOString().slice(0, 10)): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.fields ?? {})) {
    if (value === undefined) continue;
    if (key === "qualityBar" && value && typeof value === "object") {
      // The pipeline tests the game, so it stamps the verification date itself.
      set.qualityBar = { ...(value as Record<string, unknown>), lastVerified: today };
      continue;
    }
    set[key] = value;
  }
  if (input.controls) {
    // A wiki is not a play test: the run never marks bindings as verified.
    set.controls = { ...input.controls, schemes: input.controls.schemes.map((scheme) => ({ ...scheme, verified: false })) };
  }
  for (const [key, value] of Object.entries(input.integrations ?? {})) {
    if (value !== undefined) set[`integrations.${key}`] = value;
  }
  for (const [system, entry] of Object.entries(input.steps ?? {})) {
    if (entry) set[`integrations.status.${system}`] = { ...entry, checkedAt: entry.checkedAt ?? now.toISOString() };
  }
  if (Object.keys(set).length) set.adminUpdatedAt = now;
  return set;
}

/** Whether a lease is still held by this run. */
export function leaseHeld(run: { state?: string; leaseId?: string | null; leaseUntil?: Date | null }, leaseId: string, now: Date): boolean {
  return run.state === "running" && run.leaseId === leaseId && !!run.leaseUntil && run.leaseUntil.getTime() > now.getTime();
}
