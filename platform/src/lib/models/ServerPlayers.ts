import { Schema, model, models } from "mongoose";

/**
 * Player history for a customer server whose owner turned it on. Built from the
 * hosting timer's 15-minute player counts, so it holds estimates, not a log of
 * joins. Everything expires after 90 days.
 */
const EXPIRES = 90 * 24 * 3600;

const HourSchema = new Schema({
  serverId: { type: Schema.Types.ObjectId, ref: "CommunityServer", required: true },
  /** Start of the UTC hour. Hours with nobody on have no row. */
  hour: { type: Date, required: true },
  peak: { type: Number, default: 0 },
  /** Players × minutes. */
  minutes: { type: Number, default: 0 },
});
HourSchema.index({ serverId: 1, hour: 1 }, { unique: true });
HourSchema.index({ hour: 1 }, { expireAfterSeconds: EXPIRES });

/** Only for games that report names. Never an address or account id. */
const VisitorSchema = new Schema({
  serverId: { type: Schema.Types.ObjectId, ref: "CommunityServer", required: true },
  name: { type: String, required: true, maxlength: 64 },
  firstSeen: { type: Date, required: true },
  lastSeen: { type: Date, required: true },
  minutes: { type: Number, default: 0 },
  visits: { type: Number, default: 0 },
});
VisitorSchema.index({ serverId: 1, name: 1 }, { unique: true });
VisitorSchema.index({ lastSeen: 1 }, { expireAfterSeconds: EXPIRES });

export const ServerPlayerHour = models.ServerPlayerHour || model("ServerPlayerHour", HourSchema);
export const ServerVisitor = models.ServerVisitor || model("ServerVisitor", VisitorSchema);
