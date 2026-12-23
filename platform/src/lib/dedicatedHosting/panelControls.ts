import { profileRecipeSlug } from "../communityHosting/profileRecipe";
import { getServerSettingProfile } from "../serverControl/settings";
import { hasWorldBackups } from "./worldSupport";

/** The controls a rented server of this game gets in its panel. Keys match GAME_CONTROLS in panelShowcase.js. */
export function panelControls(gameSlug: string, edition = "", recipeSlug?: string | null): string[] {
  const profile = getServerSettingProfile(gameSlug, edition || null);
  const channel = profile?.controlChannel;
  const live = Boolean(channel) && channel !== "console-rimworld";
  const has = (feature: string) => Boolean(profile?.settings.some((s) => s.feature === feature));
  return [
    ((profile?.maps && live) || has("map")) && "maps",
    channel && "players",
    live && "live",
    has("bots") && "bots",
    hasWorldBackups(profileRecipeSlug({ gameSlug, editionSlug: edition || null, recipeSlug })) && "world",
  ].filter((key): key is string => typeof key === "string");
}
