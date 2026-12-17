type Candidate = { slug: string; genres: string[]; tags: string[] };

/** Reserve one spot per genre for the next title in that genre. Every
 * member of a non-singleton genre then has a stable incoming game link.
 * Rank the remaining spots by shared genres and tags. */
export function relatedGames<T extends Candidate>(game: Candidate, visible: T[]): T[] {
  const genres = new Set(game.genres);
  const tags = new Set(game.tags);
  const matches = visible.filter(item => item.slug !== game.slug && item.genres.some(g => genres.has(g)));
  const selected = new Set<T>();
  for (const genre of game.genres.slice(0, 2)) {
    const peers = matches.filter(item => item.genres.includes(genre)).sort((a,b) => a.slug.localeCompare(b.slug));
    const next = peers.find(item => item.slug.localeCompare(game.slug) > 0) ?? peers[0];
    if (next) selected.add(next);
  }
  const ranked = matches.map(item => ({
    item,
    score: 4 * item.genres.filter(g => genres.has(g)).length + item.tags.filter(t => tags.has(t)).length,
  }));
  ranked.sort((a,b) => b.score - a.score || a.item.slug.localeCompare(b.item.slug));
  for (const { item } of ranked) selected.add(item);
  return [...selected].slice(0, 20);
}
