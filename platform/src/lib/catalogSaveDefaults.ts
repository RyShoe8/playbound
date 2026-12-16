import local from "./data/reviewedSaves.json";
import steam from "./data/steamSaveDefaults.json";
import type { LauncherInstall } from "./launcherInstall";

const definitions = { ...local, ...steam };
const manifest = "https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/1af726921f61ed088c74d7e01f558f85ecf749d7/data/manifest.yaml";

// Resolve after the installer, including external store fallbacks. Never create
// an installer, modify a cached seed or replace an admin's platform choices.
export function withSaveDefaults(slug: string, recipe: LauncherInstall): LauncherInstall {
  if (!recipe.enabled || !recipe.kind || !Object.hasOwn(definitions, slug)) return recipe;
  const { fixes } = recipe;
  if (fixes && (!Object.keys(fixes).length || Object.hasOwn(fixes, "saves"))) return recipe;
  const { files, notice, source, ...directories } = { source: manifest, ...definitions[slug as keyof typeof definitions] };
  const verified = source + " - Synthetic filtered snapshot and restore tested. No in-game restore test.";
  const saves = Object.fromEntries(Object.entries(directories).map(([platform, directory]) =>
    [platform, { path: { directory, files, notice }, verified }]));
  return { ...recipe, fixes: { ...fixes, saves } };
}
