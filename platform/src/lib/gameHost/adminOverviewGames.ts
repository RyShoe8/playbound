type AgentRecipeStatus = { installed: boolean; ready: boolean; storage?: string };

export function overviewRecipeStatus(declared: boolean, agent?: AgentRecipeStatus, legacyInstalled = false) {
  // The agent builds gameStatus by iterating its enabled recipes, including staging recipes.
  const hasRecipe = declared || Boolean(agent);
  const installed = hasRecipe && (agent?.installed ?? legacyInstalled);
  const ready = hasRecipe && (agent?.ready ?? installed);
  const archived = agent?.storage === "rogly" && ready && !installed;
  return { hasRecipe, installed, ready, archived };
}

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
    .filter((slug) => slug !== "quake-ii-enhanced" && slug !== "battlefield-1943")
    .sort();
}
