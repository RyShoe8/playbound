import { Schema, model, models } from "mongoose";
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  timezone: { type: String, required: true },
  publishLooking: { type: Boolean, default: false, index: true },
  /** Old per-schedule choice, read only until it moves to User.preferences.showNameOnDiscord. */
  showNameOnDiscord: Boolean,
  window: { type: { startsAt: Date, endsAt: Date }, default: null },
  pausedUntil: Date,
  roomWatches: { type: [String], default: undefined },
  preferences: { type: Schema.Types.Mixed },
  weekly: { type: [{ _id: false, day: Number, startMinute: Number, endMinute: Number }], default: [] },
}, { timestamps: true });
export default models.PlayAvailability || model("PlayAvailability", schema);
