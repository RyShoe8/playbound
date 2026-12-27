import { Schema, model, models, type Types } from "mongoose";
import { bumpPartyVersion } from "@/lib/realtime/partyVersion";
import {
  PARTY_STATUSES,
  PARTY_VISIBILITIES,
  PARTY_MEMBER_ROLES,
  PARTY_MAX_SIZE,
  PARTY_STRUCTURAL_MAX,
} from "@/lib/playTogether/types";

/**
 * A PlayBound party — a first-class coordination object.
 *
 * Discord handles conversation. This model handles:
 *   who is playing together, what game, which edition/mods,
 *   who is invited, who has joined, who is ready, and launching.
 *
 * One active party per leader at a time (unique partial index).
 */

const PartyPublicServerSchema = new Schema(
  {
    // Only set by the party picker. No player measurements are persisted.
    pulse: { type: new Schema({ choice: String, backup: String, context: String }, { _id: false }), default: undefined },
    orbitMachine: String,
    accessId: String,
    id: { type: String, default: null },
    name: { type: String, default: null },
    host: { type: String, default: null },
    port: { type: Number, default: null },
    mod: { type: String, default: null },
    protected: { type: Boolean, default: false },
  },
  { _id: false }
);

const PartyHostedSchema = new Schema(
  {
    roomId: { type: String, default: null },
    status: {
      type: String,
      // release-pending: deleteHostRoom failed; retry later (see releasePartyHost)
      enum: ["none", "pending", "ready", "failed", "release-pending"],
      default: "none",
    },
    host: { type: String, default: null },
    port: { type: Number, default: null },
    name: { type: String, default: null },
    error: { type: String, default: null },
    roomCode: { type: String, default: null },
    provisionedAt: { type: Date, default: null },
    /** When the server was last asked for. See gameHost/partyStart.ts. */
    pendingAt: { type: Date, default: null },
    /*
     * Host-chosen server settings this room was started with. Mixed because
     * the shape is per-game and declared in src/lib/serverControl/settings.ts,
     * which is also what validates it — nothing reaches here that the game's
     * profile did not accept. Empty means the recipe's own defaults.
     */
    settings: { type: Schema.Types.Mixed, default: () => ({}) },
    /** Party leader username for game-side admin hooks (e.g. TES3MP staffRank). */
    leaderUsername: { type: String, default: null },
  },
  { _id: false }
);

/**
 * Overlay segment for `virtual-lan` games, which have no address to connect to
 * and find each other by broadcast instead.
 *
 * One NetBird group per party, one policy scoping traffic to that group, and
 * an ephemeral setup key that enrols a member's machine straight into it. The
 * key is a credential — it is handed out through an authenticated per-member
 * call, never through the party payload.
 */
const PartyLanSchema = new Schema(
  {
    groupId: { type: String, default: null },
    policyId: { type: String, default: null },
    setupKeyId: { type: String, default: null },
    // Not `select: false` — provisioning, enrolment and release all read it,
    // and a silently-absent field there fails as "no virtual LAN". It is kept
    // out of responses by `lanPayloadFromDoc` omitting it instead.
    setupKey: { type: String, default: null },
    status: {
      type: String,
      enum: ["none", "pending", "ready", "failed"],
      default: "none",
    },
    error: { type: String, default: null },
    provisionedAt: { type: Date, default: null },
    /** When status entered pending — used to retry if a prior attempt died mid-flight. */
    pendingAt: { type: Date, default: null },
  },
  { _id: false }
);

/**
 * A couch session the party is playing through.
 *
 * Games like Streets of Rage Remake have no network code at all, so there is no
 * room here and none of the other host modes apply: the leader runs the game
 * and the rest of the party send input from their phones, which arrive as
 * virtual pads on the leader's PC. The session itself lives in CouchSession —
 * this only records which one the party is using, so members can be handed the
 * join link without asking the leader to read a code out loud.
 */
const PartyCouchSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["none", "pending", "ready", "failed"],
      default: "none",
    },
    /** Short human code, also the last path segment of joinUrl. */
    joinCode: { type: String, default: null },
    joinUrl: { type: String, default: null },
    error: { type: String, default: null },
    startedAt: { type: Date, default: null },
  },
  { _id: false }
);

const PartyMemberSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: PARTY_MEMBER_ROLES,
      default: "member",
    },
    ready: { type: Boolean, default: false },
    // NetBird address reported by this member's launcher. Kept out of the
    // normal party payload and exposed only through the authenticated LAN
    // enrollment endpoint so LAN-discovery bridges can reach party peers.
    lanAddress: { type: String, default: null },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const PartyHistoricalMemberSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: PARTY_MEMBER_ROLES,
      default: "member",
    },
    joinedAt: { type: Date, default: Date.now },
    leftAt: { type: Date, default: null },
  },
  { _id: false }
);

const PartySchema = new Schema(
  {
    leaderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    members: {
      type: [PartyMemberSchema],
      default: [],
      validate: {
        /*
         * A runaway guard, not the party size limit. The schema is built
         * before any database read, so it cannot ask what an admin has set —
         * maxPartySize in PlatformLimits does that, enforced on create and
         * join. This only stops an unbounded array reaching a document.
         */
        validator: (v: unknown[]) => v.length <= PARTY_STRUCTURAL_MAX,
        message: `Party cannot exceed ${PARTY_STRUCTURAL_MAX} members`,
      },
    },

    /** All participants who were ever in the party, for session history. */
    historicalMembers: {
      type: [PartyHistoricalMemberSchema],
      default: [],
    },

    name: { type: String, default: null, maxlength: 60 },
    // Recover notification delivery after a worker restart without opening another party.
    availabilityMatch: {
      type: new Schema({ key: String, userIds: [String], expiresAt: Date }, { _id: false }),
      default: null,
    },

    /**
     * The leader's OS at creation, for attributing party telemetry.
     *
     * Party provisioning — Discord, hosting, virtual LAN — runs server-side
     * with no request behind it, so those events had no platform and every one
     * of them landed in the Ops card's Unknown bucket. Stamping it once here
     * costs nothing at creation and lets a party failure be attributed to a
     * real platform. Null for parties created before this existed, which the
     * card reports as Server rather than pretending to know.
     */
    leaderOs: { type: String, default: null },

    // Game configuration — optional at create; leader picks it in the party window.
    importedSlug: { type: String, default: null },
    gameSlug: { type: String, default: "", index: true },
    /** All game slugs played during this party session. */
    gamesPlayed: { type: [String], default: [] },
    editionSlug: { type: String, default: null },
    modSlugs: { type: [String], default: [] },
    /*
     * Host clicked a version (Install / edition pick). Preferred edition from
     * setPartyGame alone is not enough — guests must wait until the host
     * actually chooses, so they do not install ahead of / differently from the host.
     */
    versionSelectedByHost: { type: Boolean, default: false },

    /*
     * Which of OpenRA's bundled games (Red Alert / Tiberian Dawn / Dune 2000)
     * this party is playing. OpenRA's "official" edition is one client that
     * can run any of the three, so editionSlug alone cannot tell a joiner's
     * launcher which Game.Mod to launch with — it always fell back to "ra",
     * and a self-hosted Tiberian Dawn or Dune 2000 night made every join fail
     * with "the server is running an incompatible mod". Null everywhere else.
     */
    openRaMod: { type: String, enum: ["ra", "cnc", "d2k", null], default: null },

    status: {
      type: String,
      enum: PARTY_STATUSES,
      default: "forming",
      index: true,
    },

    visibility: {
      type: String,
      enum: PARTY_VISIBILITIES,
      default: "friends",
    },

    // Preview guests coordinate only. Never include tickets in member payloads.
    launchAttempt: {type:String,default:undefined},
    launchTicket: {type:String,select:false,default:undefined},
    launchUntil: {type:Date,select:false,default:undefined},
    roomVisitors: { type: [new Schema({
      ticket: String, label: String, expires: Date, entered: Date, lastMessage: Date,
    }, { _id: false })], default: undefined, select: false },
    passwordSalt: { type: String, default: null },
    passwordHash: { type: String, default: null },
    voiceEnabled: { type: Boolean, default: true },
    /** Opened from /play in another Discord server. Public by link, but kept out of #find-players. */
    unlistedOnDiscord: { type: Boolean, default: undefined },

    maxSize: {
      type: Number,
      default: PARTY_MAX_SIZE,
      min: 2,
      max: PARTY_STRUCTURAL_MAX,
    },

    /*
     * Where the room runs: "public" on a community dedicated server, "self" on
     * the leader's own machine, "dedicated" on the PlayBound VPS. Null on
     * parties created before host modes existed, and every reader treats that
     * as the game's own default — so old parties keep behaving exactly as they
     * did.
     */
    hostMode: {
      type: String,
      enum: ["self", "dedicated", "public", "couch", null],
      default: null,
    },

    // Set only after the leader's launcher confirms the local game server is
    // actually listening. `status: launching` alone merely means Start Game
    // was clicked and is not safe for members to connect to.
    selfHostReady: { type: Boolean, default: false },
    selfHostReadyAt: { type: Date, default: null },
    selfHostPort: {
      port: { type: Number, min: 1, max: 65535, default: null },
      protocol: {
        type: String,
        enum: ["udp", "tcp", "both"],
        default: "tcp",
      },
    },

    /*
     * Community dedicated server picked from the live list. Only meaningful
     * when hostMode is "public"; Join Game maps it into the hosted payload.
     */
    publicServer: { type: PartyPublicServerSchema, default: () => ({}) },

    /** Set on a room where people wait for a campaign. The id is missing until the campaign starts. */
    campaign: { type: new Schema({ id: { type: String, default: null } }, { _id: false }), default: undefined },

    tournamentMatchId: {type:Schema.Types.ObjectId,ref:"TournamentMatch",default:null},
    // Optional association with a PlatformEvent (4K).
    eventId: {
      type: Schema.Types.ObjectId,
      ref: "PlatformEvent",
      default: null,
      index: true,
    },

    // Discord voice channel coordination (4J).
    discord: {
      voiceChannelId: { type: String, default: null },
      textChannelId: { type: String, default: null },
      categoryId: { type: String, default: null },
      inviteUrl: { type: String, default: null },
      provisionedAt: { type: Date, default: null },
      cleanedAt: { type: Date, default: null },
      relocatedAt: { type: Date, default: null },
    },

    // Public VPS dedicated room for NAT-sensitive listen-server games.
    hosted: { type: PartyHostedSchema, default: () => ({}) },

    /*
     * Where the party's server runs when PlayBound runs one: free community
     * hosting, or a hosting subscription's own slots. `subscriptionSlots` is
     * how many slots it holds there, which is also its base size and how many
     * members cost the free pool nothing.
     */
    hostingSource: { type: String, enum: ["community", "subscription"], default: "community" },
    subscriptionId: { type: Schema.Types.ObjectId, ref: "DedicatedSubscription", default: null },
    subscriptionServerId: { type: Schema.Types.ObjectId, ref: "CommunityServer", default: null },
    subscriptionSlots: { type: Number, default: 0, min: 0 },
    /*
     * Opt-in: keep this party's world in the leader's saved worlds. Parties on
     * a hosting plan do not keep worlds unless the leader asks; community
     * parties keep the existing automatic behaviour.
     */
    keepWorld: { type: Boolean, default: false },

    /*
     * Party Boost held by this party. Claimed only when a join needs one of its
     * seats; one per subscription across live parties (index below).
     */
    boost: {
      type: new Schema(
        {
          userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
          subscriptionId: { type: Schema.Types.ObjectId, ref: "DedicatedSubscription", required: true },
          seats: { type: Number, required: true, min: 0 },
          claimedAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
      default: null,
    },

    /*
     * Persistent world this party's dedicated server runs (SavedWorld). Set
     * when a member picks a saved world at creation, or on first start for
     * games that keep saves. Keys the VPS save folder instead of partyId.
     */
    savedWorldId: { type: Schema.Types.ObjectId, ref: "SavedWorld", default: null },

    /*
     * Server control for a room hosted on the leader's own PC.
     *
     * Nothing can call into a home machine, so the platform writes desired
     * state and the leader's launcher reconciles against it. `desiredRevision`
     * is what it reconciles on: the launcher reports back the revision it has
     * actually applied, and anything behind means the room is still running
     * the previous settings.
     *
     * Desired state, never commands. The launcher owns the dedicated process
     * and decides how to reach the state, so this can ask for a different map
     * and nothing else.
     */
    selfHostControl: {
      settings: { type: Schema.Types.Mixed, default: () => ({}) },
      desiredRevision: { type: Number, default: 0 },
      appliedRevision: { type: Number, default: 0 },
      lastAppliedAt: { type: Date, default: null },
      lastError: { type: String, default: null },
    },

    // Shared L2 segment for LAN-discovery-only games.
    lan: { type: PartyLanSchema, default: () => ({}) },

    // Phone-controller session for games with no networking at all.
    couch: { type: PartyCouchSchema, default: () => ({}) },

    lastActivity: { type: Date, default: Date.now, index: true },
    endedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// "Which parties is this user in?" — the most common query.
PartySchema.index({ "members.userId": 1, status: 1 });
PartySchema.index({ "availabilityMatch.expiresAt": 1 }, {
  partialFilterExpression: { "availabilityMatch.expiresAt": { $type: "date" } },
});

// Sweep: find stale non-ended parties.
PartySchema.index({ status: 1, lastActivity: 1 });

// Game-page parties: "3 friends are in a party playing OpenRA."
PartySchema.index({ gameSlug: 1, status: 1 });

// One active party per leader (prevent duplicates).
PartySchema.index(
  { leaderId: 1 },
  // Partial indexes cannot use $nin, so the open statuses are listed instead;
  // keep in step with PARTY_STATUSES.
  { unique: true, partialFilterExpression: { status: { $in: ["forming", "ready", "launching", "playing"] } } }
);

// One Party Boost in use per hosting subscription, across live parties.
PartySchema.index(
  { "boost.subscriptionId": 1 },
  {
    unique: true,
    partialFilterExpression: {
      "boost.subscriptionId": { $type: "objectId" },
      status: { $in: ["forming", "ready", "launching", "playing"] },
    },
  }
);

PartySchema.index({tournamentMatchId:1},{unique:true,partialFilterExpression:{
  tournamentMatchId:{$type:"objectId"},status:{$in:["forming","ready","launching","playing"]}
}});

// Event-linked parties (4K).
PartySchema.index(
  { eventId: 1, status: 1 },
  { partialFilterExpression: { eventId: { $type: "objectId" } } }
);

// Party history: ended parties ordered newest first.
PartySchema.index({ status: 1, endedAt: -1 });
PartySchema.index({ status: 1, createdAt: -1 });

export type PartyMemberDoc = {
  userId: Types.ObjectId;
  role: string;
  ready: boolean;
  lanAddress?: string | null;
  joinedAt: Date;
};

export type PartyHistoricalMemberDoc = {
  userId: Types.ObjectId;
  role: string;
  joinedAt: Date;
  leftAt?: Date | null;
};

export type PartyDoc = {
  _id: Types.ObjectId;
  leaderId: Types.ObjectId;
  members: PartyMemberDoc[];
  historicalMembers?: PartyHistoricalMemberDoc[];
  gamesPlayed?: string[];
  name?: string | null;
  /** Leader's OS at creation; null for parties predating the field. */
  leaderOs?: string | null;
  gameSlug: string;
  editionSlug?: string | null;
  modSlugs: string[];
  versionSelectedByHost?: boolean;
  openRaMod?: "ra" | "cnc" | "d2k" | null;
  status: string;
  visibility: string;
  passwordSalt?: string | null;
  passwordHash?: string | null;
  voiceEnabled?: boolean;
  unlistedOnDiscord?: boolean;
  maxSize: number;
  /** "self" | "dedicated" | "public"; null means the game's default for parties predating host modes. */
  hostMode?: "self" | "dedicated" | "public" | null;
  selfHostReady?: boolean;
  selfHostReadyAt?: Date | null;
  selfHostPort?: {
    port?: number | null;
    protocol?: "udp" | "tcp" | "both";
  } | null;
  publicServer?: {
    pulse?: { choice: string; backup?: string; context: string };
    orbitMachine?: string;
    accessId?: string;
    id?: string | null;
    name?: string | null;
    host?: string | null;
    port?: number | null;
    mod?: string | null;
    protected?: boolean;
  } | null;
  tournamentMatchId?: Types.ObjectId | null;
  eventId?: Types.ObjectId | null;
  discord: {
    voiceChannelId?: string | null;
    textChannelId?: string | null;
    categoryId?: string | null;
    inviteUrl?: string | null;
    provisionedAt?: Date | null;
    cleanedAt?: Date | null;
    relocatedAt?: Date | null;
  };
  hostingSource?: "community" | "subscription";
  subscriptionId?: Types.ObjectId | null;
  subscriptionServerId?: Types.ObjectId | null;
  subscriptionSlots?: number;
  keepWorld?: boolean;
  boost?: {
    userId: Types.ObjectId;
    subscriptionId: Types.ObjectId;
    seats: number;
    claimedAt?: Date;
  } | null;
  hosted?: {
    roomId?: string | null;
    status?: string;
    host?: string | null;
    port?: number | null;
    name?: string | null;
    error?: string | null;
    roomCode?: string | null;
    provisionedAt?: Date | null;
    /** Per-game, declared and validated by src/lib/serverControl/settings.ts. */
    settings?: Record<string, string | number | boolean> | null;
    leaderUsername?: string | null;
  };
  selfHostControl?: {
    settings?: Record<string, string | number | boolean> | null;
    desiredRevision?: number;
    appliedRevision?: number;
    lastAppliedAt?: Date | null;
    lastError?: string | null;
  };
  lan?: {
    groupId?: string | null;
    policyId?: string | null;
    setupKeyId?: string | null;
    setupKey?: string | null;
    status?: string;
    error?: string | null;
    provisionedAt?: Date | null;
    pendingAt?: Date | null;
  };
  lastActivity: Date;
  endedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/*
 * Every write stamps the party's change marker, so members' launchers refresh
 * within a poll of ~1.5s instead of the full 3s party sync (realtime/partyVersion).
 * updateMany is not hooked: its one caller only refreshes lastActivity.
 */
PartySchema.post("save", function (doc: { _id?: unknown }) {
  bumpPartyVersion(doc?._id);
});
PartySchema.post(["updateOne", "findOneAndUpdate"], function (this: {
  getFilter(): Record<string, unknown>; getUpdate(): unknown;
}) {
  // Ready changes use an aggregation pipeline and do not change the choice.
  const filter = this.getFilter();
  bumpPartyVersion(filter?._id, Array.isArray(this.getUpdate()) && filter.hostMode === "public" &&
    filter["publicServer.host"] === null);
});

const Party = models.Party || model("Party", PartySchema);
export default Party;
