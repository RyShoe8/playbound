/** Admin testing inventory: tagged catalog games, code recipes, and agent status. */
export function dedicatedOverviewSlugs(
  communitySlugs: readonly string[],
  agentStatus: Record<string, unknown>,
  aliases: Readonly<Record<string, string>>,
  catalogSlugs: readonly string[] = []
): string[] {
  return [...new Set([...communitySlugs, ...Object.keys(agentStatus), ...catalogSlugs]
    .map((slug) => aliases[slug] || slug))]
    // Only the Original edition has a compatible VPS recipe. The stock
    // Enhanced client uses its own multiplayer lobbies, not this server.
    .filter((slug) => slug !== "quake-ii-enhanced")
    .sort();
}
