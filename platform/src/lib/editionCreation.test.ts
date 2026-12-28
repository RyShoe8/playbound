import { describe, expect, it } from "vitest";
import { changesEditionChoice, editionConflict } from "./editionCreation";
import { editionPayloadSchema } from "./editionPayload";

const game = {
  slug: "example", website: "https://example.org/play/",
  gogStoreUrl: "https://www.gog.com/en/game/example", steamAppId: "123",
  epicStoreUrl: "https://store.epicgames.com/en-US/p/example",
};
function edition(installMethod: string, installConfig: object, extra: object = {}) {
  return editionPayloadSchema.parse({
    gameSlug: game.slug, slug: "another-name", name: "Another name",
    installMethod, installConfig, ...extra,
  });
}

describe("edition creation", () => {
  it.each([
    edition("browser", { browser: { playUrl: "https://example.org/play?utm_source=new" } }),
    edition("browser", {}, { links: { website: game.website } }),
    edition("official_download", { official_download: { url: game.gogStoreUrl } }),
    edition("gog", { gog: { productUrl: "https://gog.com/de/game/example?ref=extra" } }),
    edition("steam", { steam: { appId: "123" } }),
    edition("external_installer", { external_installer: { url: "steam://install/123" } }),
    edition("external_installer", { external_installer: { url: "https://store.steampowered.com/app/123/Example/" } }),
    edition("epic", { epic: { productSlug: "example" } }),
  ])("rejects a renamed base release through $installMethod", candidate => {
    expect(editionConflict(game, candidate)).toMatch(/same game or store listing/);
  });

  it("preserves genuinely different builds even with a shared project homepage", () => {
    for (const candidate of [
      edition("browser", { browser: { playUrl: game.website + "?mode=coop" } }),
      edition("browser", { browser: { playUrl: game.website + "#multiplayer" } }),
      edition("steam", { steam: { appId: "456" } }),
      edition("gog", { gog: { productUrl: game.gogStoreUrl + "_expansion" } }),
      edition("playbound_installer", { playbound_installer: {
        kind: "locate-then-zip", requiresBaseDir: true, overlayUrl: "https://example.org/mod.zip",
      }, browser: { playUrl: game.website } }, { links: { website: game.website } }),
      edition("external_installer", { external_installer: { url: game.website } },
        { type: "private", serverName: "Community realm" }),
    ]) expect(editionConflict(game, candidate)).toBeNull();
  });

  it("keeps retired URLs reserved even when a different target is submitted", () => {
    const other = edition("browser", { browser: { playUrl: "https://example.org/other" } }, { slug: "web-wasm" });
    expect(editionConflict({ ...game, slug: "wipeout-rewrite" }, { ...other, gameSlug: "wipeout-rewrite" })).toMatch(/redirect/);
    expect(editionConflict(game, other)).toBeNull();
  });

  it("allows legacy cleanup but rechecks a change of destination or a reactivation", () => {
    const row = edition("browser", { browser: { playUrl: game.website } });
    const archived = { ...row, status: "archived" as const, visibility: "hidden" as const };
    expect(changesEditionChoice(row, archived)).toBe(false);
    expect(changesEditionChoice(archived, row)).toBe(true);
    expect(changesEditionChoice(row, { ...row, gameSlug: "different" })).toBe(true);
    expect(changesEditionChoice(row, edition("browser", { browser: { playUrl: game.website + "new" } }))).toBe(true);
  });
});
