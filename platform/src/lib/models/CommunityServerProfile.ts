import { Schema, model, models } from "mongoose";

const CommunityServerProfileSchema = new Schema({
  key: { type: String, required: true, unique: true },
  gameSlug: { type: String, required: true, index: true },
  editionSlug: { type: String, default: null },
  mod: { type: String, default: null },
  enabled: { type: Boolean, default: false },
  rotationEligible: { type: Boolean, default: false },
  verification: { type: String, enum: ["unverified", "testing", "verified", "blocked"], default: "unverified" },
  blockedReason: { type: String, default: null },
  recipeSlug: { type: String, required: true },
  queryVerified: { type: Boolean, default: false },
  queryKind: { type: String, enum: ["openra-master", "a2s-local", "agent-local", "hurry-curry-registry", "luanti-master", "hypersomnia-master", "none"], default: "none" },
  joinVerified: { type: Boolean, default: false },
  updatedBy: { type: String, default: null },
  clientVersion: { type: String, default: null },
  serverVersion: { type: String, default: null },
  baselineVersion: { type: Number, default: 1, min: 1 },
  measurementResetAt: { type: Date, default: null },
  measurementResetBy: { type: String, default: null },
  // Independent of scheduling, reservations and automated telemetry.
  sizingReviews: { type: [Schema.Types.Mixed], default: undefined },
  candidateEnvelope: { cpuCores: { type: Number, default: 0 }, ramBytes: { type: Number, default: 0 }, measuredThroughPlayers: { type: Number, default: 0 } },
  envelope: {
    cpuCores: { type: Number, default: 0, min: 0 },
    ramBytes: { type: Number, default: 0, min: 0 },
    measuredThroughPlayers: { type: Number, default: 0, min: 0 },
  },
  sampleCount: { type: Number, default: 0, min: 0 },
  lastSampleAt: { type: Date, default: null },
  lastVerifiedAt: { type: Date, default: null },
  maxPlayersOverride: { type: Number, default: null, min: 2, max: 64, validate: (value: number | null) => value == null || Number.isInteger(value) },
  weight: { type: Number, default: 1, min: 1, max: 100 },
  minimumOnlineMinutes: { type: Number, default: null, min: 0 },
  idleMinutes: { type: Number, default: null, min: 15 },
  cooldownMinutes: { type: Number, default: null, min: 0 },
}, { timestamps: true });

CommunityServerProfileSchema.index({ enabled: 1, verification: 1, rotationEligible: 1 });

export default models.CommunityServerProfile || model("CommunityServerProfile", CommunityServerProfileSchema);
