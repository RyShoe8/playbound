import { Schema, model, models } from "mongoose";

const GameSubmissionSchema = new Schema({
  kind: { type: String, enum: ["game", "mod", "edition"], default: "game" },
  baseGameSlug: String,
  baseGameTitle: String,
  title: { type: String, required: true, maxlength: 120 },
  website: { type: String, required: true, maxlength: 500 },
  gameUrl: { type: String, maxlength: 500, default: null },
  genres: { type: [String], default: [] },
  features: { type: [String], default: [] },
  githubRepo: { type: String, maxlength: 200, default: null },
  description: { type: String, required: true, maxlength: 4000 },
  license: { type: String, maxlength: 120, default: null },
  contactEmail: { type: String, required: true, lowercase: true, trim: true },
  submitterName: { type: String, maxlength: 80, default: null },
  submittedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  status: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending",
    index: true,
  },
  // Preserve the original request when staff approve it as another type.
  decision: { type: String, enum: ["game", "edition", "playtest", "mod", "reject"] },
  draftId: { type: Schema.Types.ObjectId, index: true, sparse: true },
  draftSlug: String,
  parentSlug: String,
  parentTitle: String,
  ownerUserId: { type: Schema.Types.ObjectId, ref: "User" },
  emailStatus: { type: String, enum: ["sending", "sent", "failed"] },
  emailAttemptAt: Date,
  adminNotes: { type: String, maxlength: 2000, default: null },
  createdAt: { type: Date, default: Date.now },
  decidedAt: { type: Date, default: null },
});

const GameSubmission = models.GameSubmission || model("GameSubmission", GameSubmissionSchema);
export default GameSubmission;
