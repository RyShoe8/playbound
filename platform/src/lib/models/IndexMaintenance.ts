import { Schema, model, models } from "mongoose";

// Operational checkpoint only. The built-in _id index protects the first run.
const schema = new Schema({
  _id: String,
  schemaHash: String,
  completedAt: Date,
  owner: String,
  leaseUntil: Date,
});

export default models.IndexMaintenance || model("IndexMaintenance", schema);
