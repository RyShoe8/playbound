import { expect, test } from "vitest";
import { withSaveDefaults } from "./catalogSaveDefaults";
import local from "./data/reviewedSaves.json";
import steam from "./data/steamSaveDefaults.json";
import { launchFixesSchema } from "./launchFixes";
import { toLauncherCatalogEntry } from "./launcherInstall";

const definitions = { ...local, ...steam };
const recipe = { enabled: true, kind: "external" as const, steamAppId: "2990" };
test.each(Object.keys(definitions))("%s sends valid per-platform rules to the launcher", slug => {
  const launcherInstall = withSaveDefaults(slug, { ...recipe, fixes: null });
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
