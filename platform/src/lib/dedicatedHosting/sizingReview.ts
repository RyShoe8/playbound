import { z } from "zod";
const metrics = z
  .object({
    cores: z.number().positive().max(512),
    ram: z.number().positive().max(8192),
    disk: z.number().positive().max(65536),
    upload: z.number().positive().max(100000),
    players: z.number().int().min(1).max(10000),
    ports: z.number().int().min(1).max(1024),
  })
  .strict();
export const selection = z
  .object({
    key: z.string().trim().min(1).max(250),
    os: z.enum(["ubuntu", "windows"]),
  })
  .strict();
export const change = selection.extend({
  reason: z.string().trim().min(5).max(500),
  metrics: metrics.nullable(),
  version: z.string().nullable(),
  baseline: z.number().int().positive(),
  revision: z.string().uuid().nullable(),
});
export type Review = z.infer<typeof change> & {
  date: string;
  version: string | null;
  baseline: number;
  by: string;
};
export function publicSizing(
  profile: {
    sizingReviews?: Review[];
    serverVersion?: string;
    baselineVersion?: number;
  },
  now = Date.now(),
) {
  const sizing: Partial<
    Record<Review["os"], z.infer<typeof metrics> & { date: string }>
  > = {};
  for (const os of ["windows", "ubuntu"] as const) {
    const r = profile.sizingReviews?.find((x) => x.os === os);
    if (
      !r?.metrics ||
      r.version !== (profile.serverVersion || null) ||
      r.baseline !== (profile.baselineVersion ?? 1)
    )
      continue;
    const age = now - Date.parse(r.date);
    if (!Number.isFinite(age) || age < 0 || age > 90 * 86400000) continue;
    const safe = metrics.safeParse(r.metrics);
    if (safe.success) sizing[os] = { ...safe.data, date: r.date.slice(0, 10) };
  }
  return sizing;
}
