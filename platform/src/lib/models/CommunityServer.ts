import { privateRuntimes } from "../dedicatedHosting/privateRuntimes";
import { Schema, model, models } from "mongoose";

const CommunityServerSchema = new Schema({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  gameSlug: { type: String, required: true, index: true },
  editionSlug: { type: String, default: null },
  mod: { type: String, default: null },
  regionKey: { type: String, required: true },
  profileKey: { type: String, required: true },
  settings: { type: Schema.Types.Mixed, default: {} },
  desiredState: { type: String, enum: ["running", "stopped"], default: "stopped" },
  manualPause: { type: Boolean, default: false },
  runtimeState: { type: String, enum: ["stopped", "pending", "running", "failed", "unknown"], default: "stopped" },
  health: { type: String, enum: ["unknown", "healthy", "unhealthy"], default: "unknown" },
  runtimeId: { type: String, default: null },
  steamServerId: { type: String, default: null },
  host: { type: String, default: null },
  port: { type: Number, default: null },
  playerCount: { type: Number, default: null, min: 0 },
  maxPlayerCount: { type: Number, default: null, min: 0 },
  bots: { type: Number, default: null, min: 0 },
  playerCountCheckedAt: { type: Date, default: null },
  lastOccupiedAt: { type: Date, default: null },
  onlineSince: { type: Date, default: null },
  cooldownUntil: { type: Date, default: null },
  linkedEventId: { type: Schema.Types.ObjectId, ref: "PlatformEvent", default: null },
  protectedUntil: { type: Date, default: null },
  decisionReason: { type: String, default: null },
  operationKey: { type: String, default: null },
  recoveryAttempts: { type: Number, default: 0, min: 0 },
  nextRecoveryAt: { type: Date, default: null },
  /** Failed rotation starts in a row, and when rotation may try this game again. */
  startFailures: { type: Number, default: 0, min: 0 },
  retryStartAt: { type: Date, default: null },
  lastReconciledAt: { type: Date, default: null },
  /*
   * PlayBound Dedicated. `ownerType: "user"` rows are a customer's saved
   * servers: kept out of automatic Community rotation, idle scale-down and
   * budget downsizing, and recovered when they crash (desiredState running).
   * `slug` stays the permanent public identity; `name` is the editable
   * display name.
   */
  // Persist the selected runtime for new rooms. Existing worlds need a separate migration.
  sealedToken: { type: String, select: false },
  startingPark: { type: String, select: false, maxlength: 4194309 },
  privateRuntime: { type: String, enum: Object.values(privateRuntimes), immutable: true },
  ownerType: { type: String, enum: ["community", "user"], default: "community", index: true },
  frontierHunters: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: undefined, select: false },
  ownerId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  dedicatedSubscriptionId: { type: Schema.Types.ObjectId, ref: "DedicatedSubscription", default: null, index: true },
  /** Slots this server uses while online; the entitlement counts it only while allocated. */
  stopWhenEmpty: {type:Boolean,default:false},
  emptySince: {type:Date,default:null},
  allocatedSlots: { type: Number, default: 0, min: 0 },
  privateWorkerMaxSlots: { type: Number, min: 2, max: 64, immutable: true },
  /** True while `allocatedSlots` is charged against the subscription. */
  slotsHeld: { type: Boolean, default: false },
  visibility: { type: String, enum: ["public", "unlisted", "private"], default: "public" },
  description: { type: String, default: "" },
  /** Opt-in weekly UTC restart windows. Missing days preserves legacy daily schedules. */
  maintenance: {
    enabled: { type: Boolean, default: false },
    action: { type: String, enum: ["restart", "configuration-backup"], default: "restart" },
    hourUTC: { type: Number, default: 6, min: 0, max: 23 },
    daysUTC: { type: [Number], default: undefined },
    lastCheckedAt: { type: Date, default: null },
    lastCheckResult: { type: String, default: null },
    lastDay: { type: String, default: null },
    result: { type: String, default: null },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    changedAt: { type: Date, default: null },
  },
  /** Replaces `maintenance` once the owner saves it. Times are in `timeZone` (see schedulePolicy.ts). */
  schedule: {
    type: new Schema({
      timeZone: { type: String, required: true },
      tasks: [new Schema({
        enabled: { type: Boolean, default: true },
        action: { type: String, enum: ["restart", "world-backup", "configuration-backup", "message", "wipe"], required: true },
        hour: { type: Number, min: 0, max: 23, required: true },
        minute: { type: Number, min: 0, max: 59, default: 0 },
        days: { type: [Number], required: true },
        whenBusy: { type: String, enum: ["wait", "warn"], default: "wait" },
        message: { type: String, default: "", maxlength: 140 },
        changedAt: { type: Date, default: null },
        /** Local date of the last run, claimed before the task starts. */
        lastKey: { type: String, default: null },
        lastRunAt: { type: Date, default: null },
        result: { type: String, default: null },
        warnedKey: { type: String, default: null },
        warnedAt: { type: Date, default: null },
      })],
    }, { _id: false }),
    default: undefined,
  },
  /** Daily world backup. On unless the owner turns it off. */
  worldBackups: {
    automatic: { type: Boolean, default: true },
    lastAutomaticAt: { type: Date, default: null },
    lastAttemptAt: { type: Date, default: null },
    lastResult: { type: String, default: null },
    failures: { type: Number, default: 0, min: 0 },
  },
  /** Rust only: the last time its world was replaced with a new one. */
  wipe: {
    /** Set while one runs, so two never overlap. */
    startedAt: { type: Date, default: null },
    lastAt: { type: Date, default: null },
    result: { type: String, default: null },
  },
  /** Messages to the owner when the server needs them. */
  alerts: {
    enabled: { type: Boolean, default: true },
    email: { type: Boolean, default: true },
  },
  /** Opt-in player history (see dedicatedHosting/playerHistory.ts). */
  playerHistory: {
    enabled: { type: Boolean, default: false },
    startedAt: { type: Date, default: null },
  },
  /** Since when a server that should be online has not been, and when its owner was told. */
  downSince: { type: Date, default: null },
  downAlertedAt: { type: Date, default: null },
  /** When PlayBound last restarted it for not answering. */
  frozenRestartAt: { type: Date, default: null },
  /**
   * Bans PlayBound keeps for this server. Game servers forget their ban lists
   * when they restart, so these are re-applied to every new room (see
   * `liveStateRoomId`). The address is never sent to the browser.
   */
  bans: {
    type: [
      new Schema(
        {
          name: { type: String, required: true },
          address: { type: String, required: true },
          bannedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
          at: { type: Date, default: Date.now },
        },
        { _id: true }
      ),
    ],
    default: [],
  },
  /** Map rotation, in play order, from the game's declared map list. */
  mapRotation: { type: [String], default: [] },
  /** The map the server was on at its last reconcile (games with a live console only). */
  currentMap: { type: String, default: null },
  /** The room that bans and rotation were last applied to; a new room gets them again. */
  liveStateRoomId: { type: String, default: null },
  /** People the owner has given a role on this server (see dedicatedHosting/access.ts). */
  access: {
    type: [
      new Schema(
        {
          userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
          role: { type: String, enum: ["administrator", "moderator"], required: true },
          /** What this person may do, when the owner chose more or less than the role gives. */
          permissions: { type: [String], default: undefined },
          grantedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
          grantedAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
    ],
    default: [],
  },
}, { timestamps: true });

CommunityServerSchema.index({ gameSlug: 1, editionSlug: 1, regionKey: 1 });
CommunityServerSchema.index({ desiredState: 1, runtimeState: 1 });
CommunityServerSchema.index({ "access.userId": 1 });

export default models.CommunityServer || model("CommunityServer", CommunityServerSchema);
