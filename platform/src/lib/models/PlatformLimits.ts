import mongoose, { Schema, Document, Model } from "mongoose";

/**
 * The numbers that govern parties.
 *
 * A singleton, the same shape as MirrorSettings: one document keyed by
 * `singletonKey`, unique so a second cannot be created by accident.
 *
 * The free pool and free party size, plus the Party Boost and party-server
 * knobs, so every limit in the hosting economics can change without a deploy.
 */
export interface IPlatformLimits extends Document {
  singletonKey: string;
  /**
   * Concurrent free party seats across the whole platform.
   *
   * A shared budget: every member a subscriber's own plan does not cover draws
   * on it, so how many are free depends on who is playing right now. Zero
   * turns free parties off entirely.
   */
  freePartySlotPool: number;
  /** The largest a party can get without a subscription. */
  maxFreePartySize: number;
  /** Off stops every launcher's automatic game and mod updates. */
  launcherAutoUpdates: boolean;
  /** Party Boost: hosting subscribers add extra seats to any party they are in. */
  partyBoostEnabled: boolean;
  /** Seats one Party Boost adds. */
  partyBoostSeats: number;
  /**
   * Percent of the free pool kept for free players. A new boost is refused
   * while fewer than this many pool seats are free; boosts already held stay.
   */
  partyBoostPoolReservePercent: number;
  /** Minutes an empty party server on a hosting plan runs before it stops. */
  partyServerIdleMinutes: number;
  /** Saved worlds nobody has played for this many days are deleted. */
  savedWorldRetentionDays: number;
  createdAt: Date;
  updatedAt: Date;
}

const PlatformLimitsSchema = new Schema<IPlatformLimits>(
  {
    singletonKey: { type: String, required: true, unique: true, default: "default" },
    freePartySlotPool: { type: Number, required: true, default: 200, min: 0 },
    maxFreePartySize: { type: Number, required: true, default: 8, min: 2 },
    launcherAutoUpdates: { type: Boolean, default: true },
    partyBoostEnabled: { type: Boolean, default: false },
    partyBoostSeats: { type: Number, default: 4, min: 0, max: 64 },
    partyBoostPoolReservePercent: { type: Number, default: 20, min: 0, max: 100 },
    partyServerIdleMinutes: { type: Number, default: 10, min: 1, max: 1440 },
    savedWorldRetentionDays: { type: Number, default: 30, min: 1, max: 3650 },
  },
  { timestamps: true }
);

const PlatformLimits: Model<IPlatformLimits> =
  mongoose.models.PlatformLimits ||
  mongoose.model<IPlatformLimits>("PlatformLimits", PlatformLimitsSchema);

export default PlatformLimits;
