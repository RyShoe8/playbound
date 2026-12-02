import { Schema, model, models } from "mongoose";

// Derived, rebuildable counts only. No user/session IDs or raw event properties.
const TelemetryDaySummarySchema = new Schema({
  _id: { type: Date, required: true },
  version: { type: Number, required: true },
  builtAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  rows: [{
    _id: false,
    hour: { type: Number, required: true },
    event: { type: String, required: true },
    isBot: { type: Boolean, required: true },
    count: { type: Number, required: true },
  }],
}, { collection: "telemetry_day_summaries" });

// Readers need at most 90 days. TTL applies only to these rebuildable summaries.
TelemetryDaySummarySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "summary_retention" });

export default models.TelemetryDaySummary || model("TelemetryDaySummary", TelemetryDaySummarySchema);
