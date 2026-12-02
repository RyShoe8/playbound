/** Lists retain the legacy tag; detail entries have their own bulk-clear tag. */
export const CATALOG_DETAILS_TAG = "catalog-details";

export function catalogGameTag(slug: string): string {
  return `catalog-game:${slug}`;
}

export function catalogGameTags(slugs: readonly string[]): string[] {
  return [CATALOG_DETAILS_TAG, ...new Set(slugs.map(catalogGameTag))];
}
