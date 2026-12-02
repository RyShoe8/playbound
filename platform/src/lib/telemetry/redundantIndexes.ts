import type { Db, IndexDescriptionInfo } from "mongodb";

const CANDIDATES = { event_1: "event", userId_1: "userId", isBot_1: "isBot" } as const;

function ordinary(index: IndexDescriptionInfo): boolean {
  return !index.unique && !index.sparse && !index.partialFilterExpression
    && index.expireAfterSeconds === undefined && !index.hidden;
}

/** Only these three plain prefix indexes; never touch identity, TTL or dedupe indexes. */
export function redundantTelemetryIndexes(indexes: IndexDescriptionInfo[]): string[] {
  return Object.entries(CANDIDATES).filter(([name, field]) => {
    const source = indexes.find(index => index.name === name);
    if (!source || !ordinary(source) || JSON.stringify(source.key) !== JSON.stringify({ [field]: 1 })) return false;
    return indexes.some(cover => ordinary(cover)
      && JSON.stringify(cover.key) === JSON.stringify({ [field]: 1, createdAt: -1 })
      && JSON.stringify(cover.collation ?? null) === JSON.stringify(source.collation ?? null));
  }).map(([name]) => name);
}

export async function pruneRedundantTelemetryIndexes(db: Db, apply: boolean) {
  const collection = db.collection("telemetryevents");
  const candidates = redundantTelemetryIndexes(await collection.listIndexes().toArray());
  const dropped: string[] = [];
  if (apply) for (const name of candidates) {
    // Recheck immediately before each drop in case another maintainer changed a covering index.
    if (!redundantTelemetryIndexes(await collection.listIndexes().toArray()).includes(name)) {
      throw new Error(`Index coverage changed for ${name}; stopped without dropping it`);
    }
    await collection.dropIndex(name);
    dropped.push(name);
  }
  return { candidates, dropped };
}
