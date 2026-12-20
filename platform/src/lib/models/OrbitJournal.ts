import { model, models, Schema } from "mongoose";
const Journal =
  models.OrbitJournal ||
  model(
    "OrbitJournal",
    new Schema(
      {
        _id: String,
        owner: { type: String, index: true },
        revision: String,
        entry: Schema.Types.Mixed,
      },
      { timestamps: true },
    ),
  );
export default Journal;
