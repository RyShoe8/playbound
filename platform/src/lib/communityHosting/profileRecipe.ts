import { trialFor } from "../gameHost/stagingGames";
import { getPartyHostableGame } from "@/lib/gameHost/catalog";

/** Edition-specific server recipes take precedence over old stored profile slugs. */
export function profileRecipeSlug(profile: {
  gameSlug: string;
  editionSlug?: string | null;
  recipeSlug?: string | null;
}): string {
  const trial = trialFor(profile.gameSlug, profile.editionSlug);
  if (trial) return trial.slug;
  if (profile.gameSlug === "minecraft" && (profile.editionSlug === "java" || profile.editionSlug === "bedrock")) {
    return `minecraft-${profile.editionSlug}`;
  }
  return getPartyHostableGame(profile.gameSlug, profile.editionSlug)?.slug
    || profile.recipeSlug
    || profile.gameSlug;
}
