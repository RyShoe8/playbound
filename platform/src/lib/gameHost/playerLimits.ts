import { stagingGames } from "./stagingGames";
import { PARTY_ONLY_GAMES } from "./partyOnlyGames";

/** Fixed limits enforced by the room implementations. An edition can use a
 * different engine from the base game. Never infer tier enrollment from a cap. */
const recipeCaps = new Map<string, number>([
  ["monster-hunter-frontier", 8], ["renegade-x", 8], ["firestorm", 16], ["mechwarrior-living-legends", 32], ["arma-3", 32], ["rust", 12], ["7-days-to-die", 8], ["project-zomboid", 8], ["satisfactory", 8], ["palworld", 8], ["ark-survival-evolved", 8], ["ark-survival-ascended", 8], ["enshrouded", 8],
  ["valheim", 10], ["supertuxkart", 8], ["0ad", 8], ["0-ad", 8], ["warzone-2100", 8], ["bombsquad", 8],
  ["red-eclipse", 16], ["sonic-robo-blast-2-kart", 16], ["aneurism-iv", 32], ["team-fortress-2", 32],
  ["core-keeper", 8], ["barotrauma", 16], ["open-fortress", 32],
  ["soldier-of-fortune-platinum-edition", 32], ["battlefield-1943-reborn", 24], ["quake-ii-original", 16],
  ["openspades", 32], ["unreal-tournament", 16], ["fistful-of-frags", 20],
  ["no-more-room-in-hell", 8], ["star-wars-jedi-knight-ii", 32],
]);

for (const [slug, game] of Object.entries(PARTY_ONLY_GAMES)) recipeCaps.set(slug, game.cap);
for (const trial of stagingGames) recipeCaps.set(trial.slug, trial.cap);

/** An explicit server limit is distinct from the agent's 64-slot safety ceiling. */
export function knownRecipePlayerLimit(recipe: string) {
  return recipeCaps.get(recipe) ?? null;
}

export function recipePlayerLimit(recipe: string) {
  return knownRecipePlayerLimit(recipe) ?? 64;
}

export const editionRecipes: ReadonlyMap<string, string> = new Map([
  ["battlefield-1943:reborn", "battlefield-1943-reborn"],
  ["quake-ii-enhanced:original", "quake-ii-original"],
  ["team-fortress-2:open-fortress", "open-fortress"],
  ...stagingGames.filter(t => t.edition).map(t => [t.game + ":" + t.edition, t.slug] as const),
]);

export function editionRecipeSlug(profileKey: string) {
  return editionRecipes.get(profileKey);
}

export function rentalPlayerLimit(profileKey: string, baseGameLimit?: number | null) {
  const [game, edition] = profileKey.split(":");
  const catalogLimit = (!edition || edition === "base") && baseGameLimit && baseGameLimit > 0
    ? baseGameLimit : Infinity;
  return Math.min(recipePlayerLimit(editionRecipeSlug(profileKey) ?? game), catalogLimit);
}

export const MIN_RENTAL_PLAYERS = 2;
