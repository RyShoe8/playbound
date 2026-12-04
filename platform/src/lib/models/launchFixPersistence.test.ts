import { describe, expect, it } from "vitest";
import CatalogGame from "./CatalogGame";
import Edition from "./Edition";

describe("catalog fix rollback persistence", () => {
  it("retains an empty game recipe when serializing for persistence", () => {
    const game = new CatalogGame({ launcherInstall: { kind: "direct-zip", fixes: {} } });
    expect(game.toObject().launcherInstall.fixes).toEqual({});
    expect(game.toJSON().launcherInstall.fixes).toEqual({});
  });

  it("retains empty edition overrides when serializing for persistence", () => {
    const edition = new Edition({ installConfig: { playbound_installer: { fixes: {} } } });
    expect(edition.toObject().installConfig.playbound_installer.fixes).toEqual({});
    expect(edition.toJSON().installConfig.playbound_installer.fixes).toEqual({});
  });
});
