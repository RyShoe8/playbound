export const MB = 1024 * 1024;
export function savePlan(hasPass: boolean) {
  return { keepPerGame: 1, maxBytes: (hasPass ? 250 : 100) * MB, maxAccountBytes: hasPass ? 2048 * MB : 100 * MB };
}

export type PendingUpload = { key: string; bytes: number; replaces: string | null; expires: number };
export type StoredSave = { key: string; bytes: number };
export function usage(objects: StoredSave[], pending: PendingUpload[], now: number) {
  const files = new Map(objects.map(o => [o.key, o.bytes]));
  const active = pending.filter(p => p.expires > now && !files.has(p.key));
  const usedBytes = objects.reduce((n,o) => n + o.bytes, 0);
  // Never count a future reduction as available space before a PUT succeeds.
  const reserved = active.reduce((n,p) => n + Math.max(0, p.bytes - (files.get(p.replaces || '') || 0)), 0);
  return { active, usedBytes, reserved };
}
export function canReplace(used: number, reserved: number, oldBytes: number, bytes: number, limit: number) {
  return Number.isSafeInteger(bytes) && bytes > 0 && used + reserved - oldBytes + bytes <= limit;
}
export const validScope = (s: string) => /^[a-z0-9][a-z0-9-]{0,100}$/i.test(s);

