/** CI-only, narrowly scoped maintenance; never loads local environment files. */
async function main() {
  if (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REPOSITORY !== "RyShoe8/playbound") {
    throw new Error("Run via the Telemetry maintenance workflow; local production access is disabled.");
  }
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing");
  // Imported Mongoose models must not create incidental indexes in CI.
  // Only the explicit summary createIndexes() below may create an index.
  if (process.env.NODE_ENV !== "production") throw new Error("NODE_ENV must be production for maintenance");
  const apply = process.argv.includes("--apply");
  const connection = await (await import("../src/lib/db")).default();
  try {
    const db = connection.connection.db;
    if (!db) throw new Error("Database unavailable");
    const { pruneRedundantTelemetryIndexes } = await import("../src/lib/telemetry/redundantIndexes");
    console.log(JSON.stringify(await pruneRedundantTelemetryIndexes(db, false)));
    if (!apply) return;
    const Summary = (await import("../src/lib/models/TelemetryDaySummary")).default;
    await Summary.createIndexes();
    const { refreshTelemetryDaySummaries, telemetryWindowCounts } = await import("../src/lib/telemetry/dailyCounts");
    const now = new Date();
    console.log(JSON.stringify(await refreshTelemetryDaySummaries(now)));
    const Telemetry = (await import("../src/lib/models/TelemetryEvent")).default;
    const day = 86400_000;
    const from = new Date(Math.floor(now.getTime() / day) * day - 90 * day);
    const to = new Date(Math.floor(now.getTime() / day) * day - 3 * day);
    for (const includeBots of [false, true]) {
      const derived = await telemetryWindowCounts([{ key: "verify", from, to }], includeBots, now);
      const raw = await Telemetry.aggregate<{ _id: string; count: number }>([
        { $match: { createdAt: { $gte: from, $lt: to }, ...(includeBots ? {} : { isBot: { $ne: true } }) } },
        { $group: { _id: "$event", count: { $sum: 1 } } },
      ]).option({ maxTimeMS: 30_000 });
      const expected = new Map(raw.map(row => [row._id, row.count]));
      const actual = derived.get("verify")!;
      if (actual.size !== expected.size || [...expected].some(([name, count]) => actual.get(name) !== count)) {
        throw new Error("Summary counts differ from raw events; no indexes were removed");
      }
    }
    console.log("Settled-day summary counts match raw events with and without bots.");
    console.log(JSON.stringify(await pruneRedundantTelemetryIndexes(db, true)));
  } finally { await connection.disconnect(); }
}
main().catch(error => {
  // Do not print connection objects or credentials on failure.
  console.error(error instanceof Error ? error.message : "Telemetry maintenance failed");
  process.exitCode = 1;
});
