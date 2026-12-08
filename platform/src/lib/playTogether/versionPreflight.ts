/**
 * Party preflight: who is on a different build or mod version from the host.
 *
 * Config-sync already checks that everyone has the game, the edition and the
 * mods. Many multiplayer games also refuse to connect across versions, and the
 * player only learns that from an error after launching. This compares the
 * versions the launcher reported, and only when both sides name a real
 * version: a label like "Latest release" says nothing, so it is never flagged.
 *
 * Advisory only. A gap never blocks the party, because version labels come
 * from many sources and a false alarm must not stop people playing.
 */

export type VersionGap = {
  kind: "edition" | "mod";
  /** The mod's slug; null for the game's own build. */
  slug: string | null;
  theirs: string;
  host: string;
  /** True when they are behind the host, false when ahead, null when the two cannot be ordered. */
  behind: boolean | null;
};

export function normalizeVersionLabel(value: unknown): string {
  return String(value ?? "").trim().replace(/^v(?=\d)/i, "");
}

function comparable(value: string): boolean {
  return /\d/.test(value);
}

/** -1, 0 or 1 for two plain dotted versions, null when either is not one. */
export function compareVersionLabels(a: unknown, b: unknown): -1 | 0 | 1 | null {
  const parse = (v: unknown) => {
    // A beta or build suffix can identify incompatible networking code. Do not
    // erase it and tell a party that the prerelease matches the stable build.
    const m = normalizeVersionLabel(v).match(/^(\d+(?:\.\d+)*)$/);
    return m ? m[1].split(".").map(Number) : null;
  };
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** The gap between two reported versions, or null when they match or cannot be compared. */
export function versionGap(theirs: unknown, host: unknown): { theirs: string; host: string; behind: boolean | null } | null {
  const a = normalizeVersionLabel(theirs);
  const b = normalizeVersionLabel(host);
  if (!comparable(a) || !comparable(b)) return null;
  if (a.toLowerCase() === b.toLowerCase()) return null;
  const order = compareVersionLabels(a, b);
  if (order === 0) return null;
  return { theirs: a, host: b, behind: order === null ? null : order < 0 };
}

export function memberVersionGaps(input: {
  memberEditionVersion: string | null;
  hostEditionVersion: string | null;
  memberModVersions: Map<string, string>;
  hostModVersions: Map<string, string>;
  modSlugs: string[];
}): VersionGap[] {
  const gaps: VersionGap[] = [];
  const edition = versionGap(input.memberEditionVersion, input.hostEditionVersion);
  if (edition) gaps.push({ kind: "edition", slug: null, ...edition });
  for (const slug of input.modSlugs) {
    const theirs = input.memberModVersions.get(slug);
    const host = input.hostModVersions.get(slug);
    if (!theirs || !host) continue;
    const gap = versionGap(theirs, host);
    if (gap) gaps.push({ kind: "mod", slug, ...gap });
  }
  return gaps;
}
