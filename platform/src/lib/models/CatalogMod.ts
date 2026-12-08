import { Schema, model, models } from "mongoose";
import { modLaunchConfigSchema } from "../modLaunchConfig";
import { ModHardwareRequirementsSchema } from "@/lib/models/hardwareRequirementsSchema";

const GameArtSchema = new Schema(
  {
    from: { type: String, required: true },
    to: { type: String, required: true },
    icon: { type: String, required: true },
  },
  { _id: false }
);

const InstallStepSchema = new Schema(
  {
    platform: {
      type: String,
      enum: ["all", "windows", "macos", "linux", "android", "ios"],
      default: "all",
    },
    text: { type: String, required: true },
    command: { type: String, default: null },
  },
  { _id: false }
);

const FaqSchema = new Schema(
  {
    q: { type: String, required: true },
    a: { type: String, required: true },
  },
  { _id: false }
);

const CatalogModSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    tagline: { type: String, required: true },
    description: { type: String, required: true },
    baseGameSlug: { type: String, required: true, index: true },
    /** When set, mod is scoped to one edition; null = base-game-wide. */
    editionSlug: { type: String, default: null, index: true },
    developerSlug: { type: String, required: true },
    developerName: { type: String, default: null },
    // Public duplicate consolidation only. The original identity, installs and
    // community records remain intact; targets must be another mod of this game.
    canonicalModSlug: { type: String, default: null },
    sourceReviewStatus: { type: String, enum: ["unverified", null], default: null },
    sourceReviewNote: { type: String, maxlength: 1000, default: null },
    license: { type: String, required: true },
    releaseYear: { type: Number, required: true },
    sizeMB: { type: Number, required: true, default: 0 },
    website: { type: String, required: true },
    githubRepo: { type: String, default: null },
    downloadKind: {
      type: String,
      enum: ["github-zip", "direct-zip", "external"],
      required: true,
      default: "github-zip",
    },
    assetPattern: { type: String, default: null },
    assetPatternMac: { type: String, default: null },
    assetPatternLinux: { type: String, default: null },
    directUrl: { type: String, default: null },
    installerFile: { type: String, default: null },
    archiveSha256: { type: String, default: null },
    directUrlMac: { type: String, default: null },
    directUrlLinux: { type: String, default: null },
    /** Path under the base game install dir (e.g. "mods"). Empty = game root. */
    installRelativePath: { type: String, default: "mods" },
    launchConfig: { type: new Schema({
      kind: { type: String, enum: ["base-game"], required: true },
      dataPath: { type: String, required: true },
      args: { type: [String], required: true },
      runtimeByPlatform: { type: Schema.Types.Mixed, default: undefined },
    }, { _id: false }), default: null, validate: {
      validator: (value: { toObject?: () => unknown } | null) => value == null ||
        modLaunchConfigSchema.safeParse(value.toObject ? value.toObject() : value).success,
      message: "Invalid mod launchConfig",
    } },
    art: { type: GameArtSchema, required: true },
    coverImage: { type: String, default: null },
    screenshots: { type: [String], default: [] },
    published: { type: Boolean, default: true, index: true },
    status: {
      type: String,
      enum: ["draft", "watchlist", "testing", "published", "archived"],
      default: "published",
      index: true,
    },
    managedBy: { type: String, enum: ["admin", "developer"], default: "admin" },
    ownerUserId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },

    detectedVersion: { type: String, default: null },
    lastVersionCheckAt: { type: Date, default: null },
    versionCheckStatus: {
      type: String,
      enum: ["ok", "stale", "broken", "skipped", "updated"],
      default: null,
    },
    versionCheckNote: { type: String, default: null },
    autoUpdatePinned: { type: Boolean, default: true },

    // Editorial depth — see src/lib/enrich.ts.
    longDescription: { type: String, default: null },
    whatItChanges: { type: String, default: null },
    compatibility: { type: String, default: null },
    /** Empty = all desktop OSes. Used by the launcher to hide host-OS-specific addons. */
    platforms: { type: [String], default: [] },
    hardwareRequirements: { type: ModHardwareRequirementsSchema, default: null },
    installSteps: { type: [InstallStepSchema], default: [] },
    faq: { type: [FaqSchema], default: [] },
    classificationIds: {
      type: [Schema.Types.ObjectId],
      ref: "ModClassification",
      default: [],
      index: true,
    },
  },
  { timestamps: true }
);

CatalogModSchema.index({ status: 1, title: 1 });
CatalogModSchema.index({ baseGameSlug: 1, status: 1, title: 1 });
CatalogModSchema.index({ published: 1, title: 1 });

const CatalogMod = models.CatalogMod || model("CatalogMod", CatalogModSchema);
export default CatalogMod;
