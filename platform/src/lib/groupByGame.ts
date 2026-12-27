/** Bucket once without changing the catalog order within a game. */
export function groupByGame<T extends { gameSlug: string }>(rows: Iterable<T>) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.gameSlug);
    if (group) group.push(row);
    else groups.set(row.gameSlug, [row]);
  }
  return groups;
}
