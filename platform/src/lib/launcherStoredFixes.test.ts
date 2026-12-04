import { describe, expect, it } from "vitest";
import { withStoredLauncherFixes, toLauncherCatalogEntry, type LauncherInstall } from "./launcherInstall";

describe("catalog fixes with a fallback install recipe", () => {
  const fallback: LauncherInstall = { enabled: true, kind: "external", url: "https://example.com/game" };
  it("exports a fixes-only database record to the launcher without replacing installation fields", () => {
    const fixes = { saves: { win32: { path: "%APPDATA%/Example/saves", verified: "source-confirmed" } } };
    const recipe = withStoredLauncherFixes(fallback, { fixes });
    expect(recipe).toEqual({ ...fallback, fixes });
    const entry = toLauncherCatalogEntry({ slug: "example", title: "Example", tagline: "Game", sizeMB: 1, art: { from: "#000000", to: "#ffffff" }, launcherInstall: recipe });
    expect(entry?.fixes).toEqual(fixes);
    expect(fallback).not.toHaveProperty("fixes");
  });
  it("honors explicit removal and disabled saves instead of resurrecting fallback fixes", () => {
    const recipe = { ...fallback, fixes: { saves: { path: "old", verified: "old" } } };
    expect(withStoredLauncherFixes(recipe, { fixes: null }).fixes).toBeNull();
    expect(withStoredLauncherFixes(recipe, { fixes: { saves: false } }).fixes?.saves).toBe(false);
  });
  it("keeps the fallback unchanged when no catalog fixes field exists", () => {
    expect(withStoredLauncherFixes(fallback, {})).toBe(fallback);
    expect(withStoredLauncherFixes(fallback, null)).toBe(fallback);
  });
});
