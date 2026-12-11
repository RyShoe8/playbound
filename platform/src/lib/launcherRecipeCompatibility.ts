import type { LauncherInstall } from "./launcherInstall";

/** Query capability keeps CDN variants separate without user-specific caching. */
export function installerRecipeForClient(recipe: LauncherInstall, request: Request): LauncherInstall {
  if (new URL(request.url).searchParams.get("installCapabilities") === "platform-routes-v1") return recipe;
  const result = { ...recipe };
  const scoped = recipe.addons?.filter(addon => addon.platforms?.length || addon.architectures?.length) || [];
  if (scoped.length) result.addons = recipe.addons?.filter(addon => !scoped.includes(addon));
  const fixes = recipe.fixes as { nativeSetup?: Record<string, unknown> } | undefined;
  for (const [platform, urlKey, nameKey] of [
    ["linux", "urlLinux", "fileNameLinux"], ["darwin", "urlMac", "fileNameMac"],
  ] as const) {
    const url = recipe[urlKey] || "";
    const needsNewRuntime = fixes?.nativeSetup?.[platform] ||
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
