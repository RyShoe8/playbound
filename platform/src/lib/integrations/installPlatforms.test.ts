import { describe, expect, it } from "vitest";
import { checkInstallPlatforms, desktopRecipeVerdict } from "./installPlatforms";

describe("checkInstallPlatforms", () => {
  it("passes a game whose recipe covers every listed desktop platform", () => {
    const rows = checkInstallPlatforms({
      platforms: ["Windows", "macOS", "Linux"],
      launcherInstall: { enabled: true, kind: "direct-zip", url: "https://x/win.zip", urlMac: "https://x/mac.dmg", urlLinux: "https://x/l.tar.gz" },
    });
    expect(rows.map((r) => [r.platform, r.status])).toEqual([["windows", "live"], ["macos", "live"], ["linux", "live"]]);
  });

  it("fails a platform the game claims but the recipe cannot install", () => {
    const [, mac] = checkInstallPlatforms({
      platforms: ["Windows", "macOS"],
      launcherInstall: { enabled: true, kind: "direct-installer", url: "https://x/setup.exe" },
    });
    expect(mac.status).toBe("failed");
    expect(mac.detail).toMatch(/No macOS build/);
  });

  it("marks a GitHub release without a per-OS pattern as unverified", () => {
    expect(desktopRecipeVerdict({ enabled: true, kind: "github-zip", repo: "a/b" }, "linux")?.status).toBe("unverified");
    expect(desktopRecipeVerdict({ enabled: true, kind: "github-zip", repo: "a/b", assetPatternLinux: "linux" }, "linux")?.status).toBe("live");
    expect(desktopRecipeVerdict({ enabled: true, kind: "github-jar", repo: "a/b" }, "macos")?.status).toBe("live");
  });

  it("treats an external recipe as not one-click", () => {
    const [win] = checkInstallPlatforms({ platforms: ["Windows"], launcherInstall: { enabled: true, kind: "external", url: "https://x" } });
    expect(win.status).toBe("failed");
  });

  it("uses an edition's PlayBound installer when the game has no recipe", () => {
    const [win] = checkInstallPlatforms(
      { platforms: ["Windows"], launcherInstall: { enabled: false, kind: "direct-zip" } },
      [{ name: "Remastered", installMethod: "playbound_installer", installConfig: { playbound_installer: { kind: "direct-zip", url: "https://x/r.zip" } } }]
    );
    expect(win.status).toBe("live");
    expect(win.detail).toMatch(/Remastered/);
  });

  it("ignores archived editions", () => {
    const [win] = checkInstallPlatforms(
      { platforms: ["Windows"] },
      [{ name: "Old", status: "archived", installMethod: "playbound_installer", installConfig: { playbound_installer: { kind: "direct-zip", url: "https://x" } } }]
    );
    expect(win.status).toBe("failed");
  });

  it("checks web and mobile by their own fields", () => {
    const rows = checkInstallPlatforms({ platforms: ["Web", "Android", "iOS"], browserPlayable: true, androidStoreUrl: "https://play.google.com/x" });
    expect(rows.map((r) => r.status)).toEqual(["live", "live", "failed"]);
  });
});
