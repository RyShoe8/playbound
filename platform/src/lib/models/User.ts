import { Schema, model, models } from "mongoose";

const UserSchema = new Schema({
  // Descriptive links only. No input telemetry, session codes or remote launch rights.
  linkedAccessories: {
    type: [new Schema({
      key: { type: String, required:true },
      name: { type:String, required:true },
      kind: { type:String, enum:["Controller","Flight stick","Phone"], required:true },
    },{_id:false})],
    select:false,default:undefined,
  },
  username: { type: String, unique: true, required: true },
  /** Lowercased username for a unique case-insensitive index. */
  usernameNormalized: { type: String, unique: true, sparse: true, index: true },
  email: { type: String, unique: true, required: true, lowercase: true, trim: true },
  /**
   * Only required for password accounts. Google users never set one, so this
   * is conditionally required rather than always — otherwise every OAuth
   * signup fails validation.
   */
  password: {
    type: String,
    select: false,
    required: function (this: { authProviders?: string[] }) {
      return !(this.authProviders ?? []).length;
    },
  },
  /**
   * OAuth providers linked to this account, e.g. ["google"]. An account can
   * have both a password and linked providers — see the linking rules in
   * src/lib/auth.ts.
   */
  authProviders: { type: [String], default: [] },
  /** Original registration path; linking another sign-in method never changes it. */
  signupMethod: { type: String, enum: ["google", "standard"], default: undefined },
  /** OAuth URL or the public route for an approved picture. */
  image: { type: String, default: null },
  avatarBytes: { type: Buffer, select: false },
  /**
   * True between an OAuth signup and the user choosing a PlayBound username.
   * Middleware holds them on /welcome until this clears, so no user can post
   * a review or discussion under an auto-generated placeholder.
   */
  needsUsername: { type: Boolean, default: false },
  role: { type: String, enum: ["user", "developer", "admin_viewer", "admin"], default: "user" },
  /** Unsigned launcher channel + testing catalog; independent of admin CMS access. */
  tester: { type: Boolean, default: false, index: true },
  disabled: { type: Boolean, default: false, index: true },
  deletionRequestedAt: { type: Date, select: false },
  deletionDueAt: { type: Date, select: false, index: true, sparse: true },
  deletionCodeHash: { type: String, select: false },
  deletionCodeExpires: { type: Date, select: false },
  deletionCodeEmail: { type: String, select: false },
  deletionCodeAttempts: { type: Number, select: false },
  emailVerified: { type: Boolean, default: false },
  verificationTokenHash: { type: String, select: false },
  verificationTokenExpires: { type: Date, select: false },
  signInCodeHash: { type: String, select: false },
  signInCodeExpires: { type: Date, select: false },
  signInCodeAttempts: { type: Number, select: false },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetTokenExpires: { type: Date, select: false },
  // Indexed: every launcher request looks a user up by this hash, and the
  // lookup runs before the caller is authenticated. Without the index an
  // unauthenticated request with any random Bearer token forces a full
  // collection scan.
  launcherTokenHash: { type: String, select: false, index: true, sparse: true },
  launcherTokenCreatedAt: { type: Date, select: false },
  /** One-time short-lived code for playbound://link?code= handoff (never the durable bearer). */
  launcherHandoffHash: { type: String, select: false, index: true, sparse: true },
  launcherHandoffExpiresAt: { type: Date, select: false },
  /** Denormalized community counters and moderation state. */
  community: {
    topicCount: { type: Number, default: 0 },
    replyCount: { type: Number, default: 0 },
    helpfulCount: { type: Number, default: 0 },
    warnings: { type: Number, default: 0 },
    suspendedUntil: { type: Date, default: null },
  },
  /** Optional linked identities (Phase 5). */
  connectedAccounts: {},
  /** Client-facing discovery preferences (mirrored in localStorage for guests). */
  preferences: {
    compatibilityFilter: {
      type: String,
      enum: ["compatible", "all"],
      default: "compatible",
    },
    /** When true, friends/public see this user as offline. */
    appearOffline: { type: Boolean, default: false },
    /** When true, friends see online/away but not current game activity. */
    hideActivityFromFriends: { type: Boolean, default: false },
    /** When false, friends cannot send play invites. */
    allowPlayInvites: { type: Boolean, default: true },
    /** When false, Discord's #find-players counts this player without naming them. Unset means shown. */
    showNameOnDiscord: { type: Boolean },
    /** When false, skip friend-started-playing / LFG notifications. */
    notifyFriendActivity: { type: Boolean, default: true },
    /**
     * When true, any signed-in player can find this user by a game in their
     * library. Opt-in: a library is private until its owner says otherwise.
     */
    findableByGames: { type: Boolean, default: false },
    /**
     * Global discovery mode. ALL is the default — a first visit must not look
     * secretly filtered. Cookie is what the request reads; this persists it
     * across devices.
     */
    discoveryMode: {
      type: String,
      enum: ["FREE", "PAID", "ALL"],
    },
  },
  createdAt: { type: Date, default: Date.now },
});

UserSchema.pre("validate", function normalizeUsernameField() {
  const username = this.get("username");
  if (typeof username === "string") {
    this.set("usernameNormalized", username.trim().toLowerCase());
  }
});

const User = models.User || model("User", UserSchema);
export default User;
