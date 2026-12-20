import { Schema, model, models, type Model } from "mongoose";
import type { RecordState } from "@/lib/publicFacts/evidence";

export type EvidenceDocument = RecordState & {
  _id: string;
  updatedAt: Date;
  history: { at: Date; action: string; actor: string; reason: string; revision: number; previous?: RecordState["live"] }[];
};
const schema = new Schema<EvidenceDocument>({
  _id: String, scope: { type: Schema.Types.Mixed, required: true },
  revision: { type: Number, required: true },
  draft: Schema.Types.Mixed, live: Schema.Types.Mixed,
  updatedAt: { type: Date, required: true },
  history: [{ _id: false, at: Date, action: String, actor: String, reason: String,
    revision: Number, previous: Schema.Types.Mixed }],
}, { versionKey: false });
schema.index({ "scope.game": 1, "live.expires": 1 });
schema.index({ "live.guide": 1, "live.expires": 1 });
schema.index({ updatedAt: -1 });
export default (models.CatalogEvidence as Model<EvidenceDocument> | undefined)
  ?? model<EvidenceDocument>("CatalogEvidence", schema);
