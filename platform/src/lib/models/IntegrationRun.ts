import { Schema, model, models } from "mongoose";

/**
 * One run of the Nucleas Game integrator for one game.
 *
 * Admin "Add game" (or "Run integration" on a game's Status page) queues a run;
 * Nucleas claims it over the signed /api/integrations/nucleas/games endpoint,
 * writes step results, and completes it. The lease fences a late worker: every
 * write must carry the runId of the current lease.
 */
const CandidateSchema = new Schema(
  {
    kind: { type: String, enum: ["edition", "mod"], required: true },
    title: { type: String, required: true, maxlength: 200 },
    url: { type: String, required: true, maxlength: 2000 },
    why: { type: String, default: "", maxlength: 1000 },
    sources: { type: [String], default: [] },
  },
  { _id: false }
);

const LogSchema = new Schema(
  {
    at: { type: Date, required: true },
    stage: { type: String, required: true, maxlength: 60 },
    message: { type: String, required: true, maxlength: 1000 },
  },
  { _id: false }
);

const IntegrationRunSchema = new Schema(
  {
    /** Set once the game exists (at queue time for an existing game). */
    slug: { type: String, default: null, index: true },
    sourceUrl: { type: String, default: null, maxlength: 2000 },
    state: {
      type: String,
      enum: ["queued", "running", "done", "failed", "cancelled"],
      default: "queued",
      index: true,
    },
    requestedBy: { type: String, default: null },
    leaseId: { type: String, default: null },
    leaseUntil: { type: Date, default: null },
    attempts: { type: Number, default: 0 },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    /** Model spend reported by Nucleas, in millionths of a dollar. */
    costMicros: { type: Number, default: 0 },
    budgetMicros: { type: Number, default: 5_000_000 },
    summary: { type: String, default: "", maxlength: 4000 },
    error: { type: String, default: null, maxlength: 2000 },
    candidates: { type: [CandidateSchema], default: [] },
    logs: { type: [LogSchema], default: [] },
  },
  { timestamps: true }
);

IntegrationRunSchema.index({ state: 1, createdAt: 1 });

const IntegrationRun = models.IntegrationRun || model("IntegrationRun", IntegrationRunSchema);
export default IntegrationRun;
