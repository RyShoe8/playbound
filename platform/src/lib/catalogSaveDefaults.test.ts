import { expect, test } from "vitest";
import { withSaveDefaults } from "./catalogSaveDefaults";
import local from "./data/reviewedSaves.json";
import steam from "./data/steamSaveDefaults.json";
import { launchFixesSchema } from "./launchFixes";
import { toLauncherCatalogEntry } from "./launcherInstall";

const definitions = { ...local, ...steam };
const recipe = { enabled: true, kind: "external" as const, steamAppId: "2990" };
test.each(Object.keys(definitions))("%s sends valid per-platform rules to the launcher", slug => {
  const url = slug.startsWith("s-t-a-l-k-e-r-") ? "https://www.gog.com/en/game/stalker_" + slug.slice("s-t-a-l-k-e-r-".length).replaceAll("-", "_") : undefined;
  const launcherInstall = withSaveDefaults(slug, { ...recipe, url, steamAppId: slug === "the-elder-scrolls-v-skyrim-special-edition" ? "489830" : recipe.steamAppId, fixes: null });
  const fixes = launchFixesSchema.parse(launcherInstall.fixes);
  expect(Object.keys(fixes.saves || {}).length).toBeGreaterThan(0);
  expect(toLauncherCatalogEntry({ slug, title: slug, tagline: slug, sizeMB: 0, art: { from: '#000', to: '#fff' }, launcherInstall })?.fixes).toEqual(fixes);
});

test("preserves overrides, revocations, disabled and unrelated recipes", () => {
  for (const fixes of [{}, { saves: false as const }, { saves: { linux: false as const } }]) {
    const stored = { ...recipe, fixes };
    expect(withSaveDefaults("flatout-2", stored)).toBe(stored);
  }
  const disabled = { ...recipe, enabled: false };
  expect(withSaveDefaults("flatout-2", disabled)).toBe(disabled);
  expect(withSaveDefaults("flatout", recipe)).toBe(recipe);
  expect(withSaveDefaults("flatout-2", recipe)).not.toBe(recipe);
  expect(recipe).not.toHaveProperty("fixes");
});

test("Skyrim Special Edition separates GOG and Steam folders and skips ambiguous routes", () => {
  const resolve = (url: string) => withSaveDefaults("the-elder-scrolls-v-skyrim-special-edition", { enabled: true, kind: "external", url });
  const steam = resolve("https://store.steampowered.com/app/489830/");
  const gog = resolve("https://www.gog.com/en/game/the_elder_scrolls_v_skyrim_special_edition");
  expect(JSON.stringify(steam.fixes)).toContain("Skyrim Special Edition/Saves");
  expect(JSON.stringify(gog.fixes)).toContain("Skyrim Special Edition GOG/Saves");
  expect(JSON.stringify(gog.fixes)).toContain("GOG save slots");
  expect(resolve("https://www.gog.com/en/game/the_elder_scrolls_v_skyrim_special_edition_other").fixes).toBeUndefined();
});

test("keeps GOG classic saves separate from other editions and titles", () => {
  const slug = "s-t-a-l-k-e-r-clear-sky";
  for (const url of ["https://store.steampowered.com/app/20510/", "https://www.gog.com/en/game/stalker_clear_sky_enhanced", "https://www.gog.com/en/game/stalker_call_of_pripyat"]) {
    expect(withSaveDefaults(slug, { ...recipe, url }).fixes).toBeUndefined();
  }
  expect(JSON.stringify(withSaveDefaults(slug, { ...recipe, url: "https://www.gog.com/en/game/stalker_clear_sky?ref=game" }).fixes)).toContain("Stalker-STCS/savedgames");
});
