export const WORLD_BACKUP_GAMES = [
  "aneurism-iv",
  "ark-survival-ascended", "enshrouded",
  "ark-survival-evolved", "minecraft-bedrock", "minecraft-java", "7-days-to-die", "palworld", "project-zomboid", "satisfactory", "rust", "valheim",
  "teeworlds", "bzflag", "hedgewars", "openarena", "battle-for-wesnoth",
  "mindustry", "openttd", "luanti", "freeciv", "morrowind",
  "terraria", "factorio", "core-keeper", "vintage-story", "rimworld-together",
  "barotrauma", "dont-starve-together", "necesse",
  "0-ad", "assaultcube", "flightgear", "freedoom", "hurry-curry", "hypersomnia",
  "medal-of-honor-allied-assault", "supertuxkart", "wolfenstein-enemy-territory", "xonotic", "ysoccer",
  "earth-2140-trilogy", "openhv", "openra", "space-station-14", "trackmania",
  "triplea", "unturned", "unvanquished", "veloren",
] as const;

export function hasWorldBackups(recipeSlug: string): boolean {
  return (WORLD_BACKUP_GAMES as readonly string[]).includes(recipeSlug);
}

// Rust keeps private player tokens and admin configuration alongside its world.
export function hasWorldFileBrowser(recipeSlug: string): boolean {
  return recipeSlug !== "rust" && hasWorldBackups(recipeSlug);
}
