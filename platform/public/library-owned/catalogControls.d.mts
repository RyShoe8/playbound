export function isCatalogTag(value: unknown): value is string;
export const catalogTitles: { games: string; editions: string; mods: string };
export const ratingNames: readonly string[];
export const storageRating: string;
export const unknownRating: string;
export const performanceLabel: string;
export const performanceOptions: readonly (readonly [string, string])[];
export const profileHint: string;
export const ratingError: string;
export function matchesPerformance(value: string, rating?: string): boolean;
export function catalogCount(rows: readonly { slug: string }[]): number;
export function formatCount(count: number): string;

export const editionShortcuts: readonly (readonly ["owned" | "multiplayer" | "active" | "controller", string])[];
type LocalBuild = { exe?: string | null; pending?: boolean; editionSlug?: string | null };
export function ownedBaseSlugs(
  entries: readonly { gameSlug: string; baseOwned?: boolean }[],
  installed?: readonly (LocalBuild & { slug: string; installedEditions?: LocalBuild[] })[],
): Set<string>;
