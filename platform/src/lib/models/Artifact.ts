import mongoose, { Schema, Document, Model } from "mongoose";

export type ArtifactType =
  | "game"
  | "edition"
  | "game_patch"
  | "mod"
  | "modpack"
  | "runtime"
  | "dependency"
  | "launcher"
  | "installer"
  | "configuration";

export type VpsStatus = "missing" | "uploading" | "verified" | "corrupted" | "offline";
export type S3ArchiveStatus = "missing" | "uploading" | "verified" | "failed";

export type R2Status =
  | "not_cached"
  | "candidate"
  | "queued"
  | "uploading"
  | "verifying"
  | "cached"
  | "eviction_candidate"
  | "evicting";

export interface IArtifact extends Document {
  artifactId: string; // e.g. "holocure-0.7.1"
  gameSlug?: string | null;
  version: string;
  artifactType: ArtifactType;
  filename: string;
  relativePath: string; // e.g. "games/holocure/0.7.1/holocure-playbound.zip"
  sizeBytes: number;
  sha256: string;
  sha512?: string;
  publicLauncherRelease?: boolean;
  signedLauncherUpload?: boolean;
  licenseStatus: string;
  mirrorEnabled: boolean;
  redistributionAllowed: boolean;
  vpsStatus: VpsStatus;
  s3ArchiveStatus: S3ArchiveStatus;
  s3ArchiveStatusMessage?: string | null;
  autoArchiveSource?: string | null;
  autoArchiveAttempts: number;
  autoArchiveNextAttemptAt?: Date | null;
  /** Most recent archive-transfer result from the VPS; operational metadata only. */
  vpsStatusMessage?: string | null;
  r2Status: R2Status;
  /** Most recent R2 promotion/upload result; operational metadata only. */
  r2StatusMessage?: string | null;
  r2PromotionScore: number;
  r2LastPromoted?: Date | null;
  r2LastEvicted?: Date | null;
  r2Protected: boolean;
  r2Disabled: boolean;
  totalDownloads: number;
  recentDownloads: number;
  averageDownloadSpeed: number; // bytes / sec
  lastPublicSuccess?: Date | null;
  lastPublicFailure?: Date | null;
  publicSuccessCount: number;
  publicFailureCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const ArtifactSchema = new Schema<IArtifact>(
  {
    artifactId: { type: String, required: true, unique: true, index: true },
    gameSlug: { type: String, default: null, index: true },
    version: { type: String, required: true },
    artifactType: {
      type: String,
      required: true,
      enum: [
        "game",
        "edition",
        "game_patch",
        "mod",
        "modpack",
        "runtime",
        "dependency",
        "launcher",
        "installer",
        "configuration",
      ],
      default: "game",
      index: true,
    },
    filename: { type: String, required: true },
    relativePath: { type: String, required: true },
    sizeBytes: { type: Number, required: true, default: 0 },
    /*
     * Not required: an artifact discovered from a download often has no
     * verified checksum yet, and Mongoose treats "" as failing `required` —
     * which meant every on-demand registration threw a ValidationError, the
     * telemetry route 500'd, and the launcher swallowed it. Empty means
     * "unknown", which is the truth until something verifies the file.
     */
    sha256: { type: String, default: "", index: true },
    sha512: { type: String, default: "" },
    publicLauncherRelease: Boolean,
    signedLauncherUpload: Boolean,
    licenseStatus: { type: String, default: "redistributable" },
    mirrorEnabled: { type: Boolean, default: true, index: true },
    redistributionAllowed: { type: Boolean, default: true },
    vpsStatus: {
      type: String,
      enum: ["missing", "uploading", "verified", "corrupted", "offline"],
      default: "verified",
      index: true,
    },
    s3ArchiveStatus: { type: String, enum: ["missing", "uploading", "verified", "failed"], default: "missing", index: true },
    s3ArchiveStatusMessage: { type: String, default: null },
    autoArchiveSource: { type: String, default: null },
    autoArchiveAttempts: { type: Number, default: 0 },
    autoArchiveNextAttemptAt: { type: Date, default: null, index: true },
    vpsStatusMessage: { type: String, default: null },
    r2Status: {
      type: String,
      enum: [
        "not_cached",
        "candidate",
        "queued",
        "uploading",
        "verifying",
        "cached",
        "eviction_candidate",
        "evicting",
      ],
      default: "not_cached",
      index: true,
    },
    r2StatusMessage: { type: String, default: null },
    r2PromotionScore: { type: Number, default: 0, index: true },
    r2LastPromoted: { type: Date, default: null },
    r2LastEvicted: { type: Date, default: null },
    r2Protected: { type: Boolean, default: false },
    r2Disabled: { type: Boolean, default: false },
    totalDownloads: { type: Number, default: 0 },
    recentDownloads: { type: Number, default: 0 },
    averageDownloadSpeed: { type: Number, default: 0 },
    lastPublicSuccess: { type: Date, default: null },
    lastPublicFailure: { type: Date, default: null },
    publicSuccessCount: { type: Number, default: 0 },
    publicFailureCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

ArtifactSchema.index({ r2Status: 1, r2PromotionScore: -1 });

const Artifact: Model<IArtifact> =
  mongoose.models.Artifact || mongoose.model<IArtifact>("Artifact", ArtifactSchema);

export default Artifact;
