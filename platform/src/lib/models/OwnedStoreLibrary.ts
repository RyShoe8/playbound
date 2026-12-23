import { Schema, model, models } from "mongoose";

const game = new Schema({
  store: String, id: String, title: String, playniteId: String, coverUrl: String,
}, { _id: false });
const library = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  source: { type: String, required: true },
  // Only an explicit Steam import has an account ID. Never infer one from a device.
  steamId: String,
  syncAfter: Number,
  syncIssue: Boolean,
  games: { type: [game], required: true },
}, { timestamps: true });
library.index({ userId: 1, source: 1 }, { unique: true });
export default models.OwnedStoreLibrary || model("OwnedStoreLibrary", library);
