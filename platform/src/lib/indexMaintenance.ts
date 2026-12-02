import { createHash, randomUUID } from "node:crypto";
import type { Model } from "mongoose";
import IndexMaintenance from "./models/IndexMaintenance";
import { ensureIndexes, type EnsureIndexesResult } from "./ensureIndexes";

const CHECKPOINT = "declared-indexes";
const DAY_MS = 24 * 60 * 60_000;
const LEASE_MS = 6 * 60_000;

export function indexSchemaHash(models: Model<unknown>[]): string {
  const declarations = models.map(model => ({
    collection: model.collection.name,
    indexes: model.schema.indexes(),
  })).sort((a, b) => a.collection.localeCompare(b.collection));
  // Preserve compound-index key order: {a: 1, b: 1} is not {b: 1, a: 1}.
  return createHash("sha256").update(JSON.stringify(declarations)).digest("hex");
}

/** Hourly wake-up, full check only for changed declarations or the daily drift check. */
export async function maintainIndexes(
  models: Model<unknown>[],
  options: { now?: Date; check?: () => Promise<EnsureIndexesResult> } = {}
): Promise<EnsureIndexesResult | { skipped: "unchanged" | "running" }> {
  const now = options.now ?? new Date();
  const schemaHash = indexSchemaHash(models);
  // One small indexed read replaces listIndexes across every collection.
  const current = await IndexMaintenance.findById(CHECKPOINT).lean();
  if (current?.schemaHash === schemaHash && current.completedAt &&
      new Date(current.completedAt).getTime() > now.getTime() - DAY_MS) {
    return { skipped: "unchanged" };
  }
  const owner = randomUUID();
  try {
    const lease = await IndexMaintenance.findOneAndUpdate({
      _id: CHECKPOINT,
      $or: [{ leaseUntil: { $lte: now } }, { leaseUntil: null }],
    }, { $set: { owner, leaseUntil: new Date(now.getTime() + LEASE_MS) } },
    { upsert: true, returnDocument: "after" }).lean();
    if (!lease) return { skipped: "running" };
    // Another checker may have finished between our read and lease acquisition.
    if (lease.schemaHash === schemaHash && lease.completedAt &&
        new Date(lease.completedAt).getTime() > now.getTime() - DAY_MS) {
      await IndexMaintenance.updateOne({ _id: CHECKPOINT, owner }, { $unset: { owner: 1, leaseUntil: 1 } });
      return { skipped: "unchanged" };
    }
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return { skipped: "running" };
    throw error;
  }
  try {
    const result = await (options.check?.() ?? ensureIndexes(models, { apply: true, budgetMs: 240_000 }));
    if (!result.failed.length && !result.partial) {
      await IndexMaintenance.updateOne({ _id: CHECKPOINT, owner }, { $set: { schemaHash, completedAt: now } });
    }
    return result;
  } finally {
    // A failed/partial run is retried next hour; a killed run's lease expires.
    await IndexMaintenance.updateOne({ _id: CHECKPOINT, owner }, { $unset: { owner: 1, leaseUntil: 1 } });
  }
}
