import { worldMinimumMiB } from "../../../game-host/worldRooms.js";
import { pendingEditions, pendingGameRequirement, pendingRuntimeEditions } from "../dedicatedHosting/pendingGames";

// Private Java and Bedrock recipes only appear on staging agents. A production
// host with those flags off must not invite the operator to install or test them.
export function overviewRequirements(slug: string) {
  const key = pendingRuntimeEditions[slug] ?? slug;
  return {
    requirement: pendingEditions.get(key) ?? pendingGameRequirement(slug),
    privateStaging: key === "minecraft:java" || key === "minecraft:bedrock",
  };
}

// Only rule out a test that cannot fit even on an empty machine. The agent
// handles current memory pressure and simultaneous starts at launch time.
export function startupCapacityBlock(slug: string, totalBytes?: number) {
  const minimum = worldMinimumMiB(slug);
  if (!minimum || !totalBytes || totalBytes <= 0 || totalBytes >= minimum * 2 ** 20) return null;
  return `Startup requires ${minimum} MiB including the host reserve. This VPS has ${Math.floor(totalBytes / 2 ** 20)} MiB total.`;
}

export function pendingOverviewEditions(
  editions: readonly { gameSlug: string; slug: string; name: string }[],
  titles: ReadonlyMap<string, string>,
  recipes: readonly string[],
) {
  const rows = new Map<string, string>();
  const existing = new Set(recipes.map(slug => pendingRuntimeEditions[slug] ?? slug));
  for (const ed of editions) {
    const key = ed.gameSlug + ":" + ed.slug;
    const title = titles.get(ed.gameSlug);
    if (!title || !pendingEditions.has(key) || existing.has(key)) continue;
    rows.set(key, title + " · " + ed.name);
  }
  return rows;
}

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
