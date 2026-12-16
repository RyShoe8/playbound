import definitions from "./data/reviewedSaves.json";
import type { LauncherInstall } from "./launcherInstall";

const verified = "Ludusavi manifest 1af726921f61ed088c74d7e01f558f85ecf749d7. Synthetic filtered snapshot and restore tested. No in-game restore test.";

// Resolve after the installer, including external store fallbacks. Never create
// an installer, modify a cached seed or replace an admin's platform choices.
export function withSaveDefaults(slug: string, recipe: LauncherInstall): LauncherInstall {
  if (!recipe.enabled || !recipe.kind || !Object.hasOwn(definitions, slug)) return recipe;
  const { fixes } = recipe;
  if (fixes && (!Object.keys(fixes).length || Object.hasOwn(fixes, "saves"))) return recipe;
  const { files, notice, ...directories } = definitions[slug as keyof typeof definitions];
  const saves = Object.fromEntries(Object.entries(directories).map(([platform, directory]) =>
    [platform, { path: { directory, files, notice }, verified }]));
  return { ...recipe, fixes: { ...fixes, saves } };
}
