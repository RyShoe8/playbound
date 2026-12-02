/** One deterministic five-minute slice per item, covering the catalog daily.
 * Stable keys avoid a database cursor that could skip a newly inserted title. */
export const VERSION_SWEEP_SLOTS = 288;

export function catalogVersionSlot(kind: "game" | "edition" | "mod", key: string): number {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(`${kind}:${key}`)) {
    hash = Math.imul(hash ^ byte, 16777619) >>> 0;
  }
  return hash % VERSION_SWEEP_SLOTS;
}

export function currentVersionSlot(now = Date.now()): number {
  return Math.floor(now / (5 * 60_000)) % VERSION_SWEEP_SLOTS;
}
