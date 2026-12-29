import type { LauncherInstall } from "./launcherInstall";

/** Query capability keeps CDN variants separate without user-specific caching. */
export function installerRecipeForClient(recipe: LauncherInstall, request: Request): LauncherInstall {
  const params = new URL(request.url).searchParams;
  const capability = params.get("installCapabilities");
  const picker = params.get("worldPicker");
  if (recipe.fixes?.saves && Object.values(recipe.fixes.saves).some(value => {
    const dir = value?.path?.directory;
    if (dir?.requires !== "picked-world" || picker === "9") return false;
    if (dir.game === "1942" || dir.game === "blue-revolver-demo") return true;
    if (picker === "8") return false;
    if (dir.game === "poco" || dir.game === "unfortunate-spacemen") return true;
    if (picker === "7") return false;
    if (dir.game === "resident-evil-containment") return true;
    if (picker === "6") return false;
    if (["marble-blast","norco-act-one","wings-of-dawn"].includes(dir.game)) return true;
    if (picker === "5") return false;
    if (["veloren","gemrb","minecraft","dont-starve-together"].includes(dir.game)) return true;
    if (picker === "4") return false;
    if (dir.game === "castlevania-revamped") return true;
    if (picker === "3") return false;
    return dir.game === "shock-troopers" || picker !== "2" &&
      (picker !== "1" || dir.game === "grand-theft-auto-v-legacy");
  })) {
    const fixes = {...recipe.fixes};
    delete fixes.saves;
    recipe = {...recipe, fixes};
  }
  if (capability === "platform-routes-v2") return recipe;
  if (capability === "platform-routes-v1") {
    if (!recipe.fixes?.macUnrealAssets) return recipe;
    const result = { ...recipe };
    delete result.urlMac;
    delete result.fileNameMac;
    return result;
  }
  const result = { ...recipe };
  const scoped = recipe.addons?.filter(addon => addon.platforms?.length || addon.architectures?.length) || [];
  if (scoped.length) result.addons = recipe.addons?.filter(addon => !scoped.includes(addon));
  const fixes = recipe.fixes as { nativeSetup?: Record<string, unknown> } | undefined;
  for (const [platform, urlKey, nameKey] of [
    ["linux", "urlLinux", "fileNameLinux"], ["darwin", "urlMac", "fileNameMac"],
  ] as const) {
    const url = recipe[urlKey] || "";
    const needsNewRuntime = (platform === "darwin" && recipe.fixes?.macUnrealAssets) || fixes?.nativeSetup?.[platform] ||
      /^https:\/\/packages\.debian\.org\/stable\//.test(url) ||
      /^https:\/\/store\.steampowered\.com\/app\//.test(url) ||
      scoped.some(addon => addon.required && (!addon.platforms?.length || addon.platforms.includes(platform)));
    if (needsNewRuntime) {
      delete result[urlKey];
      delete result[nameKey];
    }
  }
  return result;
}
