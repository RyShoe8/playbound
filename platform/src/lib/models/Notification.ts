import { Schema, model, models } from "mongoose";

export const NOTIFICATION_TYPES = [
  "submission_decision",
  "profile_picture_removed",
  "friend_message",
  "friend_request",
  "friend_request_accepted",
  "event_rsvp_confirmed",
  "event_reminder",
  "event_starting",
  "campaign_highlights",
  "tournament_match_reminder",
  "tournament_advanced",
  "play_invite",
  "play_invite_accepted",
  "play_invite_declined",
  "friend_started_playing",
  "friend_looking_for_players",
  // Phase 4 — Parties
  "party_invite",
  "party_joined",
  "party_ready",
  "party_launched",
  "party_leader_changed",
  // Looking to Party Matching
  "room_suggestion",
  "ltp_match_found",
  "ltp_party_ready",
  // Dedicated hosting: down, back online, backups failing
  "server_alert",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

const NotificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true, index: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, maxlength: 1000, default: null },
    href: { type: String, maxlength: 500, default: "/friends" },
    dedupeKey: { type: String, default: null },
    readAt: { type: Date, default: null },
    /** Set by the Discord bot when it forwards this as a direct message. */
    discordPingedAt: { type: Date, default: undefined },
    meta: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, readAt: 1 });
NotificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });

const Notification = models.Notification || model("Notification", NotificationSchema);
export default Notification;
