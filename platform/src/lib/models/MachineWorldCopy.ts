import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

/** One world on its way from one of an owner's machines to another. */
const schema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    owner: { type: String, required: true },
    game: { type: String, required: true },
    from: { type: String, required: true },
    fromRoom: { type: Number, required: true },
    to: { type: String, required: true },
    toRoom: { type: Number, required: true },
    state: { type: String, enum: ["packing", "sending", "arriving", "done", "failed"], required: true },
    error: String,
    bytes: Number,
    sha256: String,
    /** The machine that the current step waits for. Empty once the copy has ended. */
    waiting: String,
    checkedAt: Date,
    /** Whether the first machine has answered at all. */
    started: { type: Boolean, default: false },
    expires: { type: Date, required: true },
    /** False until nothing of this copy is left in storage. */
    cleared: { type: Boolean, default: false },
  },
  { timestamps: true },
);
schema.index({ owner: 1, createdAt: -1 });
schema.index({ waiting: 1 }, { sparse: true });
schema.index({ cleared: 1, expires: 1 });
export type WorldCopy = InferSchemaType<typeof schema>;
export const MachineWorldCopy: Model<WorldCopy> =
  models.MachineWorldCopy || model<WorldCopy>("MachineWorldCopy", schema);
