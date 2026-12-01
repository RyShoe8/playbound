/** Preserve tab/filter deep links when following a permanent page redirect. */
export function withPageQuery(
  path: string,
  values: Record<string, string | string[] | undefined> = {},
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      query.append(key, item);
    }
  }
  return query.size ? `${path}?${query}` : path;
}

/** Category names are editorial labels; public URLs use the lowercase form. */
export function gearPagePath(category: string, slug?: string): string {
  return `/gear/${category.toLowerCase()}${slug ? `/${slug}` : ""}`;
}
