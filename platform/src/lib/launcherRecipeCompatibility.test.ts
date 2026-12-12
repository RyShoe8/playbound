import { expect, it } from "vitest";
import { installerRecipeForClient } from "./launcherRecipeCompatibility";
import type { LauncherInstall } from "./launcherInstall";

const legacy = new Request("https://playbound.club/api/launcher/catalog");
it("Mac two-stage installs are hidden from v1 while Linux routes are preserved", () => {
  const recipe = { enabled: true, kind: "direct-installer", urlMac: "https://example.com/app.dmg", urlLinux: "https://example.com/install.sh", fixes: { macUnrealAssets: {} } } as LauncherInstall;
  expect(installerRecipeForClient(recipe, legacy).urlMac).toBeUndefined();
  const v1 = installerRecipeForClient(recipe, new Request(`${legacy.url}?installCapabilities=platform-routes-v1`));
  expect(v1.urlMac).toBeUndefined();
  expect(v1.urlLinux).toBe(recipe.urlLinux);
  expect(installerRecipeForClient(recipe, new Request(`${legacy.url}?installCapabilities=platform-routes-v2`))).toBe(recipe);
});
it("old launchers retain Windows installers without receiving mandatory Linux content", () => {
  const recipe: LauncherInstall = { enabled: true, kind: "direct-zip", url: "https://example.com/windows.zip",
    urlLinux: "https://example.com/linux.zip", addons: [{ id: "linux", name: "Linux content", url: "https://example.com/content.zip", fileName: "content.zip", required: true, platforms: ["linux"] }] };
  const filtered = installerRecipeForClient(recipe, legacy);
  expect(filtered.url).toBe(recipe.url);
  expect(filtered.urlLinux).toBeUndefined();
  expect(filtered.addons).toEqual([]);
  expect(recipe.addons).toHaveLength(1);
  const modern = new Request(`${legacy.url}?installCapabilities=platform-routes-v1`);
  expect(installerRecipeForClient(recipe, modern)).toBe(recipe);
});
it("legacy clients never receive a setup script, package webpage or platform Steam override", () => {
  for (const urlLinux of ["https://packages.debian.org/stable/game", "https://store.steampowered.com/app/230410/"]) {
    expect(installerRecipeForClient({ enabled: true, kind: "direct-installer", urlLinux }, legacy).urlLinux).toBeUndefined();
  }
  const recipe = { enabled: true, kind: "direct-installer", urlLinux: "https://example.com/setup.sh", fixes: { nativeSetup: { linux: {} } } } as LauncherInstall;
  expect(installerRecipeForClient(recipe, legacy).urlLinux).toBeUndefined();
});
