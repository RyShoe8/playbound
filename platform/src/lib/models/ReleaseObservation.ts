import { model, models, Schema, type Model } from "mongoose";

type Observation = {
  _id: string;
  game: string;
  entity: "game" | "edition" | "mod";
  target: string;
  version: string;
  observed: Date;
  changes: { version: string; observed: Date }[];
};
const schema = new Schema<Observation>({
  _id: String, game: String, entity: String, target: String,
  version: String, observed: Date,
  changes: [{ _id: false, version: String, observed: Date }],
}, { versionKey: false });
schema.index({ game: 1, observed: -1 });
export default (models.ReleaseObservation as Model<Observation> | undefined)
  ?? model<Observation>("ReleaseObservation", schema);
