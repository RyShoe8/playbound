import { Schema, model, models } from "mongoose";

const game = new Schema({
  store: String, id: String, title: String, playniteId: String, coverUrl: String, epicArtifact: String,
}, { _id: false });
const library = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  source: { type: String, required: true },
  // Steam profile lookups and Galaxy account references are explicit. File imports remain source-scoped.
  steamId: String,
  steam: Schema.Types.Mixed,
  label: String,
  libraryOff: Boolean,
  achievements: Boolean,
  progress: {type:[Schema.Types.Mixed],select:false,default:undefined},
  progressSummary: Schema.Types.Mixed,
  revision: {type:Number, default:0},
  snapshotAt: Date,
  retryUntil: Number,
  selectedAt: Number,
  accountRef: String,
  syncDevice: String,
  syncAfter: Number,
  syncIssue: Boolean,
  games: { type: [game], required: true },
}, { timestamps: true });
library.index({ userId: 1, source: 1 }, { unique: true });
export default models.OwnedStoreLibrary || model("OwnedStoreLibrary", library);
