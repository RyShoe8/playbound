import { getPartyHostableGame } from "@/lib/gameHost/catalog";

/** Edition-specific server recipes take precedence over old stored profile slugs. */
export function profileRecipeSlug(profile: {
  gameSlug: string;
  editionSlug?: string | null;
  recipeSlug?: string | null;
}): string {
  if (profile.gameSlug === "minecraft" && (profile.editionSlug === "java" || profile.editionSlug === "bedrock")) {
    return `minecraft-${profile.editionSlug}`;
  }
  return getPartyHostableGame(profile.gameSlug, profile.editionSlug)?.slug
    || profile.recipeSlug
    || profile.gameSlug;
}
