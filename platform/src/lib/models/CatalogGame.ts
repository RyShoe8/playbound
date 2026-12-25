import { SoundtrackSchema } from "@/lib/soundtrackModelSchema";
import { Schema, model, models } from "mongoose";
import { HardwareRequirementsBlockSchema } from "@/lib/models/hardwareRequirementsSchema";
import { LAUNCHER_INSTALL_KINDS } from "@/lib/launcherInstall";
import { CATALOG_STATUSES } from "@/lib/catalogStatus";

const GameArtSchema = new Schema(
  {
    from: { type: String, required: true },
    to: { type: String, required: true },
    icon: { type: String, required: true },
  },
  { _id: false }
);

const SystemRequirementsSchema = new Schema(
  {
    min: { type: String, required: true },
    recommended: { type: String, required: true },
  },
  { _id: false }
);

const LauncherInstallSchema = new Schema(
  {
    enabled: { type: Boolean, default: true },
    kind: {
      type: String,
      enum: LAUNCHER_INSTALL_KINDS,
      required: true,
    },
    repo: { type: String, default: null },
    assetPattern: { type: String, default: null },
    exeHint: { type: String, default: null },
    url: { type: String, default: null },
    urlMac: { type: String, default: null },
    /** Intel Mac override; urlMac is the Apple Silicon / default build. */
    urlMacX64: { type: String, default: null },
    urlWinArm64: { type: String, default: null },
    urlLinuxArm64: { type: String, default: null },
    urlLinux: { type: String, default: null },
    /** Per-platform release-asset patterns for the github-* kinds. */
    assetPatternMac: { type: String, default: null },
    assetPatternLinux: { type: String, default: null },
    fileName: { type: String, default: null },
    fileNameMac: { type: String, default: null },
    fileNameLinux: { type: String, default: null },
    /** itch.io's upload_id for the specific file a page's Download button should resolve — a page can list several. */
    uploadId: { type: String, default: null },
    versionLabel: { type: String, default: null },
    steamAppId: { type: String, default: null },
    addons: { type: [new Schema({
      id: { type: String, required: true }, name: { type: String, required: true },
      description: String, url: { type: String, required: true },
      fileName: { type: String, required: true }, required: Boolean,
      platforms: { type: [{ type: String, enum: ["win32", "darwin", "linux"] }], default: undefined },
      architectures: { type: [{ type: String, enum: ["x64", "arm64", "ia32"] }], default: undefined },
      sha256: { type: String, match: /^[a-f0-9]{64}$/i }, extract: Boolean, dest: String, reuse: Boolean,
    }, { _id: false })], default: undefined },
    steamPrerequisites: {
      type: [
        new Schema(
          {
            appId: { type: String, required: true },
            name: { type: String, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    knownExePaths: { type: [String], default: [] },
    archiveInstallerName: { type: String, default: null },
    registryTitles: { type: [String], default: [] },
    installRoot: { type: String, default: null },
    connectArgs: { type: [String], default: [] },
    launchArgs: { type: [String], default: undefined },
    note: { type: String, default: null },
    detectedVersion: { type: String, default: null },
    lastVersionCheckAt: { type: Date, default: null },
    versionCheckStatus: {
      type: String,
      enum: ["ok", "stale", "broken", "skipped", "updated"],
      default: null,
    },
    versionCheckNote: { type: String, default: null },
    autoUpdatePinned: { type: Boolean, default: true },
    overlayUrl: { type: String, default: null },
    overlayFileName: { type: String, default: null },
    overlayDest: { type: String, default: null },
    unwrapSingleRoot: { type: Boolean, default: false },
    needsDosBox: { type: Boolean, default: false },
    needsAdmin: { type: Boolean, default: false },
    needsDirectDrawWrapper: { type: Boolean, default: false },
    needsDotNetMajor: { type: Number, default: null },
    /** Per-game launch fixes the launcher applies; shape in src/lib/launchFixes.ts. */
    fixes: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false, minimize: false }
);

/** Score against the published PlayBound Bar criteria. */
const QualityBarSchema = new Schema(
  {
    genuinelyFree: { type: Boolean, default: false },
    finished: { type: Boolean, default: false },
    activelyMaintained: { type: Boolean, default: false },
    standsAlone: { type: Boolean, default: false },
    highQuality: { type: Boolean, default: false },
    /** Legacy field — kept so older Mongo docs still load; read via normalizeQualityBar. */
    wontDisappear: { type: Boolean, default: false },
    verdict: { type: String, default: "" },
    lastVerified: { type: String, default: "" },
  },
  { _id: false }
);

const RetailOfferSchema = new Schema(
  {
    retailer: { type: String, required: true },
    url: { type: String, required: true },
    priceCents: { type: Number, required: true },
    /** Store's undiscounted price at the last check; above priceCents = on sale. */
    listPriceCents: { type: Number, default: null },
    affiliate: { type: Boolean, default: true },
    lastCheckedAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    matchSource: { type: String, enum: ["auto", "manual"], default: "manual" },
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

/** Lobby login for Zero-K / 0 A.D. server listings (admin-only; not public). */
const ServerLobbyAuthSchema = new Schema(
  {
    username: { type: String, default: null },
    password: { type: String, default: null },
  },
  { _id: false }
);

const CatalogGameSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    /**
     * Slugs this game used to live at. Renaming would otherwise 404 every
     * indexed URL, inbound link and shared page for the old slug, so the old
     * value is kept here and /games/[slug] 301s from it to the current one.
     */
    previousSlugs: { type: [String], default: [], index: true },
    title: { type: String, required: true },
    tagline: { type: String, required: true },
    description: { type: String, required: true },
    developerSlug: { type: String, required: true },
    developerName: { type: String, default: null },
    genres: { type: [String], default: [] },
    tags: { type: [String], default: [] },
    /** Alternate search names — "WoW", "C&C". Indexed; never displayed. */
    aliases: { type: [String], default: [], index: true },
    license: { type: String, required: true },
    engine: { type: String, trim: true, maxlength: 120 },
    releaseYear: { type: Number, required: true },
    sizeMB: { type: Number, required: true },
    platforms: { type: [String], default: [] },
    features: { type: [String], default: [] },
    hasControllerSupport: { type: Boolean, default: null },
    hasFlightstickSupport: { type: Boolean, default: null },
    /**
     * Real max concurrent players in a single session, for the games that have
     * one — a lobby cap, a match size, a server slot count. Null for
     * single-player-only titles and for anything not yet verified; never a
     * guess, because it feeds game pages and structured data
     * that crawlers read as fact.
     */
    maxPlayers: { type: Number, default: null },
    launchMethods: { type: [String], default: [] },
    browserPlayable: { type: Boolean, default: false },
    steamDeck: { type: Boolean, default: false },
    website: { type: String, required: true },
    steamAppId: { type: String, default: null },
    androidStoreUrl: { type: String, default: null },
    iosStoreUrl: { type: String, default: null },
    githubRepo: { type: String, default: null },
    gameOfWeek: { type: Boolean, default: false },
    hiddenGem: { type: Boolean, default: false },
    /** Overview leads with catalog content unlocked by owning this copy. */
    multiPassExclusive: { type:Boolean, default:false },
    masterCopy: { type: Boolean, default: false },
    /** Admin checklist: catalog info for this title is fully entered. */
    complete: { type: Boolean, default: false },
    /*
     * How the game is acquired. Absent on every existing document, and absent
     * reads as free — which is what the catalog was when this was added, so
     * nothing changes until a game is deliberately classified.
     *
     * Prices are cents. Nothing here decides Free vs Value on its own; the
     * resolver in lib/access does, because it can see dependencies this
     * document cannot.
     */
    access: {
      priceType: {
        type: String,
        enum: ["FREE", "PAID", "PAID_BASE_GAME_REQUIRED"],
      },
      regularPriceCents: { type: Number, default: null },
      currentPriceCents: { type: Number, default: null },
      /** Judged against the ceiling — deliberately not the sale price. */
      qualifyingPriceCents: { type: Number, default: null },
      currency: { type: String, default: "USD" },
      purchaseRequired: { type: Boolean, default: false },
      requiresBaseGameAssets: { type: Boolean, default: false },
      requiresOwnedBaseGame: { type: Boolean, default: false },
      /** Slugs of games this one cannot be played without. */
      requiresGameSlugs: { type: [String], default: [] },
      requiredExternalGameName: { type: String, default: null },
      /**
       * Where to buy it. Current price is the cheapest active row.
       * Eligibility still uses qualifyingPriceCents, not these.
       */
      offers: { type: [RetailOfferSchema], default: [] },
    },
    /*
     * `opsHealth` used to live here — a stored triage light that failures set
     * to yellow and only a human click cleared. The admin lights are derived
     * from telemetry now (lib/admin/gameOpsHealth.ts), so the field is gone
     * from the schema. Existing documents keep theirs harmlessly; nothing
     * reads it.
     */
    art: { type: GameArtSchema, required: true },
    coverImage: { type: String, default: null },
    screenshots: { type: [String], default: [] },
    videos: { type: [String], default: [] },
    systemRequirements: { type: SystemRequirementsSchema, required: true },
    /** Optional structured requirements for the compatibility engine (additive to free-text). */
    hardwareRequirements: { type: HardwareRequirementsBlockSchema, default: null },

    /*
     * Default controls, per input method. Mixed shape rather than a strict
     * sub-schema: the bindings list is free-form enough that a strict schema
     * here would reject rows the zod layer already validated, and validation
     * belongs in one place.
     */
    controls: { type: Schema.Types.Mixed, default: null },
    /** Per-game system wiring and pipeline status. Schema: lib/integrations/catalogConfig.ts. */
    integrations: { type: Schema.Types.Mixed, default: undefined },
    launcherInstall: { type: LauncherInstallSchema, default: null },
    serverLobbyAuth: { type: ServerLobbyAuthSchema, default: null },
    installCount: { type: Number, default: 0 },

    // Editorial depth — see SEO-STRATEGY.md §4.3.
    verdictHighlight: { type: String, trim: true },
    qualityBar: { type: QualityBarSchema, default: null },
    longDescription: { type: String, default: null },
    whyWePickedIt: { type: String, default: null },
    thatOneThing: { type: String, default: null },
    installSteps: { type: [InstallStepSchema], default: [] },
    firstPlaySteps: { type: [InstallStepSchema], default: [] },
    multiplayerGamingSteps: { type: [InstallStepSchema], default: [] },
    faq: { type: [FaqSchema], default: [] },
    bestFor: { type: [String], default: [] },
    notFor: { type: [String], default: [] },
    comparableTo: { type: [String], default: [] },
    soundtrack: { type: SoundtrackSchema, default: null },
    published: { type: Boolean, default: true, index: true },
    /**
     * When this game was last moved to published.
     *
     * The admin list had a Published column but nothing to put in it, so it
     * showed createdAt — which for an imported game is the day the row was
     * written, not the day anyone published it. Set whenever status becomes
     * published; left alone otherwise, so unpublishing does not erase it.
     */
    publishedAt: { type: Date, default: null },
    /** Only first-publication transitions are queued; legacy published games stay untouched. */
    discordAnnouncement: {
      publishedAt: { type: Date, default: null },
      sentAt: { type: Date, default: null },
      lastAttemptAt: { type: Date, default: null },
    },
    status: {
      type: String,
      enum: CATALOG_STATUSES,
      default: "published",
      index: true,
    },
    /**
     * Whether PlayBound actively supports this game (launcher, editions, mods,
     * compatibility profiles, etc.). Games discovered solely through free
     * promotions enter the catalog with `false` — they appear in free-game
     * views but not in the main curated catalog or discover page.
     */
    playboundSupported: { type: Boolean, default: true, index: true },
    /** Epic Games Store product page URL (for matching). */
    epicStoreUrl: { type: String, default: null },
    /** GOG product page URL (for matching). */
    gogStoreUrl: { type: String, default: null },
    /** Store-specific IDs for cross-platform matching. */
    externalIds: {
      epic: { type: String, default: null },
      steam: { type: String, default: null },
      gog: { type: String, default: null },
    },
    submissionId: { type: Schema.Types.ObjectId, ref: "GameSubmission", default: null },
    managedBy: { type: String, enum: ["admin", "developer"], default: "admin" },
    ownerUserId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    communityLinks: {
      officialDiscord: {
        inviteUrl: { type: String, default: null },
        serverName: { type: String, default: null },
        verified: { type: Boolean, default: false },
        verifiedSourceUrl: { type: String, default: null },
        verifiedAt: { type: Date, default: null },
      },
      playboundDiscord: {
        guildId: { type: String, default: null },
        channelId: { type: String, default: null },
        channelName: { type: String, default: null },
        inviteCode: { type: String, default: null },
        inviteUrl: { type: String, default: null },
        provisionedAt: { type: Date, default: null },
      },
    },
    /**
     * When this game was last edited or modified by an administrator in the admin section.
     * Isolated from frontend telemetry (e.g. installCount increments) and automated cron jobs.
     */
    adminUpdatedAt: { type: Date, default: null, index: true },
  },
  // Empty fixes objects explicitly revoke a recipe; do not strip them on save.
  { timestamps: true, minimize: false }
);

CatalogGameSchema.index({ adminUpdatedAt: -1 });
CatalogGameSchema.index({ updatedAt: -1 });
CatalogGameSchema.index({ status: 1, playboundSupported: 1, title: 1 });
CatalogGameSchema.index({ "launcherInstall.versionCheckStatus": 1 });

const CatalogGame = models.CatalogGame || model("CatalogGame", CatalogGameSchema);
export default CatalogGame;
