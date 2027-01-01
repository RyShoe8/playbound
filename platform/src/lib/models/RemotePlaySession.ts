import { Schema, model, models } from "mongoose";

/** Short-lived control plane only. Rubylight and Nightjar exchange video and input directly. */
const RemotePlaySessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    hostDeviceId: { type: String, required: true, index: true },
    clientDeviceId: { type: String, required: true, index: true },
    gameSlug: { type: String, required: true, index: true },
    editionSlug: { type: String, default: null },

    provider: { type: String, enum: ["builtin", "nightjar"], default: "builtin" },
    video: Schema.Types.Mixed,
    protocol: { type: Number, default: 1 },
    requestKey: String,
    targetProof: String,
    generation: String,
    phase: String,
    reserved: Boolean,
    deadline: Date,
    claimedAt: Date,
    connectedAt: Date,
    launchedAt: Date,
    canEnd: Boolean,
    failureCode: String,
    reconnects: Number,
    firstFrameAt: Date,
    clientSeenAt: Date,
    intent: String,
    status: {
      type: String,
      // requested: client asked, waiting for host to notice.
      // ready: paired bridge connected and game launched.
      // streaming: Nightjar reported actual displayed frames.
      // ended: game exited on the host, or the client disconnected.
      // declined: host was busy / user cancelled before "ready".
      enum: ["requested", "ready", "streaming", "ended", "declined"],
      default: "requested",
      index: true,
    },
    startedAt: { type: Date, required: true, default: Date.now },
    endedAt: { type: Date, default: null },
    terminationReason: {
      type: String,
      enum: ["player_exit", "game_crashed", "host_offline", "network_error", "repaired", null],
      default: null,
    },

    averageLatencyMs: { type: Number, default: null },
    averageBitrateMbps: { type: Number, default: null },
    packetLossPct: { type: Number, default: null },

    lastHeartbeat: { type: Date, required: true, default: Date.now, index: true },
    // A session that never reaches "ended" (crashed host, killed process)
    // must still disappear — same TTL contract as MultiplayerSession/CouchSession.
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

RemotePlaySessionSchema.index({ hostDeviceId: 1, status: 1 });

RemotePlaySessionSchema.index(
  { userId: 1, hostDeviceId: 1 },
  {
    unique: true,
    partialFilterExpression: { reserved: true },
  },
);
RemotePlaySessionSchema.index(
  { userId: 1, clientDeviceId: 1, requestKey: 1 },
  {
    unique: true,
    partialFilterExpression: { requestKey: { $type: "string" } },
  },
);

const RemotePlaySession = models.RemotePlaySession || model("RemotePlaySession", RemotePlaySessionSchema);
export default RemotePlaySession;
