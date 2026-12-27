import { describe, expect, it, vi } from "vitest";
import { discoverLauncherInstall, findDirectInstaller } from "./discoverInstall";

describe("GOG installer discovery", () => {
  it("keeps the product page ahead of the optional Steam fallback", async () => {
    const website = "https://www.gog.com/en/game/homeworld_remastered_collection";
    const result = await discoverLauncherInstall({ website, steamAppId: "244160" });
    expect(result.recipe).toMatchObject({ enabled: true, kind: "external", url: website });
  });

  it("ignores Galaxy even on an external publisher page", async () => {
    const galaxy = '<a href="https://webinstallers.gog-statics.com/download/GOG_Galaxy_2.0.exe?payload=test">Galaxy</a>';
    const page = vi.fn(async () => new Response(galaxy));
    vi.stubGlobal("fetch", page);
    try {
      expect(await findDirectInstaller("https://example.org/game")).toBeNull();
      page.mockImplementation(async () => new Response(galaxy + '<a href="/setup.exe">Install</a>'));
      expect(await findDirectInstaller("https://example.org/game")).toMatchObject({ url: "https://example.org/setup.exe" });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
