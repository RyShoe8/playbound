import { getPartyHostableGame } from "./catalog";
import { recipePlayerLimit } from "./playerLimits";
import { resolvedHostMode } from "@/lib/multiplayer/hostModes";

/** Only a party using a managed room inherits that room's player ceiling. */
export function hostedPartyLimit(doc: {
  gameSlug?: unknown; editionSlug?: unknown; hostMode?: unknown; hosted?: unknown;
}): number | undefined {
  const game = typeof doc.gameSlug === "string" ? doc.gameSlug : "";
  if (!game) return undefined;
  if (game === "stalker-anomaly") return 5;
  if (game === "star-wars-dark-forces-remaster") return 8;
  const edition = typeof doc.editionSlug === "string" ? doc.editionSlug : null;
  const hosted = doc.hosted as { roomId?: string | null } | undefined;
  const mode = typeof doc.hostMode === "string" ? doc.hostMode : null;
  if (resolvedHostMode(game, mode, hosted, edition) !== "dedicated") return undefined;
  const recipe = getPartyHostableGame(game, edition);
  return recipe ? recipePlayerLimit(recipe.slug) : undefined;
}

export function partyBrowserName(title: string, partyId: string): string {
  const suffix = partyId.replace(/[^a-zA-Z0-9]/g, "").slice(-6);
  const label = title.replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, 23).trim() || "PlayBound";
  return suffix ? label + "-" + suffix : label;
}
