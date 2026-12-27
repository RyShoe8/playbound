import { afterEach, describe, expect, it } from "vitest";
import { setCatalogIntegrations } from "@/lib/integrations/overlay";
import path from "node:path";
import { collectLauncherFeatureIndex, launchFixModuleNames } from "../../scripts/launcherFeatureIndex.collect";
import {
  countEnhancements,
  ENHANCEMENT_COPY,
  deriveGameEnhancements,
  deriveEditionEnhancements,
  summarizeCatalogEnhancements,
  launcherFeatureIndex,
  type EnhancementEditionInput,
  type EnhancementGameInput,
} from "./launcherEnhancements";

const keys = (list: { key: string }[]) => list.map((e) => e.key);

describe("cloud save coverage notices", () => {
  const rule = (notice: string) => ({ path: { directory: "{installDir}/saves", files: ["*.sav"], notice }, verified: "Source confirmed" });
  const game = { slug: "save-notice-fixture", title: "Fixture", launcherInstall: { enabled: true, kind: "direct-zip", fixes: {
    saves: { win32: rule("Save slots only; trail progress is excluded."), darwin: rule("Mac saves require the same game version."), linux: false },
  } } } as Parameters<typeof deriveGameEnhancements>[0]["game"];
  it("shows catalog limitations with their platform and respects selected edition platforms", () => {
    const feature = deriveGameEnhancements({ game }).find(e => e.key === "cloud_saves");
    expect(feature?.detail).toContain("Windows: Save slots only; trail progress is excluded.");
    expect(feature?.detail).toContain("macOS: Mac saves require the same game version.");
    const selected = deriveEditionEnhancements({ game, edition: edition({ slug: "windows", platforms: ["Windows"] }) }).find(e => e.key === "cloud_saves");
    expect(selected?.detail).toContain("trail progress is excluded");
    expect(selected?.detail).not.toContain("Mac saves");
  });
  it("explains the storage allowance and keeps the GZDoom version and folder requirements", () => {
    const notice = "Windows GZDoom 4.14.2 default Saved Games folder for Simon’s Destiny 1.4 only. Portable builds and custom save paths are excluded. Restore with the same game and engine versions.";
    const fixture = { ...game, launcherInstall: { ...game.launcherInstall, fixes: { saves: { win32: rule(notice) } } } } as typeof game;
    const saves = deriveGameEnhancements({ game: fixture }).find(e => e.key === "cloud_saves");
    expect(saves?.platforms).toEqual(["Windows"]);
    expect(saves?.detail).toContain("100 MB of cloud storage across all games");
    expect(saves?.detail).toContain("Multi Pass includes 2 GB");
    expect(saves?.detail).toContain("250 MB per backup");
    expect(saves?.detail).toContain("Simon’s Destiny 1.4 with GZDoom 4.14.2");
    expect(saves?.detail).toContain("default Windows Saved Games folder");
    expect(saves?.detail).toContain("Portable installs and custom save folders");
    expect(saves?.detail).not.toContain("Windows: Windows");
  });
  it("keeps manual folder setup and shows the same account limits for editions", () => {
    const selected = deriveEditionEnhancements({ game: { ...game, slug: "minecraft" }, edition: edition({ slug: "windows", platforms: ["Windows"] }) });
    const detail = selected.find(e => e.key === "cloud_saves")?.detail;
    expect(detail).toContain("link one folder");
    expect(detail).toContain("100 MB");
    expect(detail).not.toContain("each time you close");
  });
  it("uses only the active edition recipe's notice and removes it on opt-out", () => {
    const selected = edition({ slug: "mod", installConfig: { playbound_installer: { fixes: { saves: { win32: rule("Mod save slots only.") } } } } });
    const feature = deriveEditionEnhancements({ game, edition: selected }).find(e => e.key === "cloud_saves");
    expect(feature?.detail).toContain("Mod save slots only.");
    expect(feature?.detail).not.toContain("trail progress");
    const off = edition({ ...selected, installConfig: { playbound_installer: { fixes: { saves: false } } } });
    expect(keys(deriveEditionEnhancements({ game, edition: off }))).not.toContain("cloud_saves");
    const parentOff = { ...game, launcherInstall: { ...game.launcherInstall, fixes: { saves: false } } } as typeof game;
    expect(deriveGameEnhancements({ game: parentOff, editions: [selected] }).find(e => e.key === "cloud_saves")?.detail).toContain("mod — Windows: Mod save slots only.");
  });
});

describe("optional game tweak promotion", () => {
  const option = { id: "wide", label: "Widescreen", platforms: ["win32"], onlineSafe: false,
    whenOn: [{ writer: "ini-set", path: "{installDir}/settings.ini", params: {} }] };
  const game = { slug: "tweak-fixture", title: "Fixture", launcherInstall: { enabled: true, kind: "direct-zip", fixes: { options: [option] } } } as Parameters<typeof deriveGameEnhancements>[0]["game"];
  it("names actual options, platforms and online limitations", () => {
    const feature = deriveGameEnhancements({ game }).find(e => e.key === "game_options");
    expect(feature?.detail).toContain("Widescreen");
    expect(feature?.detail).toContain("unsuitable for online play");
    expect(feature?.platforms).toEqual(["Windows"]);
    expect(summarizeCatalogEnhancements([game], new Map()).find(e => e.key === "game_options")?.count).toBe(1);
  });
  it("respects edition-only options, overrides, and recipe removal", () => {
    const scoped = { ...game, launcherInstall: { ...game.launcherInstall, fixes: { options: [{ ...option, editions: ["wide-edition"] }] } } } as typeof game;
    const selected = edition({ slug: "wide-edition", name: "Wide Edition" });
    expect(deriveGameEnhancements({ game: scoped, editions: [selected] }).find(e => e.key === "game_options")?.editions).toEqual(["Wide Edition"]);
    expect(keys(deriveEditionEnhancements({ game: scoped, edition: selected }))).toContain("game_options");
    expect(keys(deriveEditionEnhancements({ game: scoped, edition: edition({ slug: "plain" }) }))).not.toContain("game_options");
    expect(keys(deriveEditionEnhancements({ game, edition: edition({ slug: "off", installConfig: { playbound_installer: { fixes: { options: [] } } } }) }))).not.toContain("game_options");
    expect(summarizeCatalogEnhancements([{ ...game, launcherInstall: { ...game.launcherInstall, fixes: {} } } as typeof game], new Map()).some(e => e.key === "game_options")).toBe(false);
  });
  it("requires an action that can actually run on the option's platform", () => {
    const invalid = { ...option, whenOn: [{ ...option.whenOn[0], platforms: ["linux"] }] };
    const restricted = { ...game, launcherInstall: { ...game.launcherInstall, fixes: { options: [invalid] } } } as typeof game;
    expect(keys(deriveGameEnhancements({ game: restricted }))).not.toContain("game_options");
    expect(keys(deriveGameEnhancements({ game: { ...game, platforms: ["Linux"] } }))).not.toContain("game_options");
    expect(keys(deriveEditionEnhancements({ game: { ...game, platforms: ["Linux"] }, edition: edition({ slug: "windows", platforms: ["Windows"] }) }))).toContain("game_options");
  });
});

describe("edition enhancement scope", () => {
  const game = { slug: "edition-scope-fixture", title: "Parent", launcherInstall: { enabled: true, kind: "direct-zip", fixes: {
    saves: { win32: { path: "{installDir}/save", verified: "Fixture verified save location" } },
    configs: [{ writer: "hardware-defaults", editions: ["tuned"], path: "{installDir}/config.json", params: {} }],
  } } } as Parameters<typeof deriveEditionEnhancements>[0]["game"];
  it("inherits saves but respects edition opt-outs and config filters", () => {
    expect(keys(deriveEditionEnhancements({ game, edition: edition({ slug: "plain" }) }))).toEqual(["cloud_saves"]);
    const selected = edition({ slug: "tuned", installConfig: { playbound_installer: { fixes: { saves: false } } } });
    const result = deriveEditionEnhancements({ game, edition: selected });
    expect(keys(result)).not.toContain("cloud_saves");
    expect(keys(result)).toContain("hardware_defaults");
    expect(result.every(e => !e.editions)).toBe(true);
  });
  it("uses only the selected edition's runtime and controller coverage", () => {
    const selected = edition({ slug: "classic", installConfig: { playbound_installer: { needsDosBox: true } } });
    const result = deriveEditionEnhancements({ game, edition: selected, controlProfiles: { base: false, editionSlugs: ["different"] } });
    expect(keys(result)).toContain("runtime_setup");
    expect(keys(result)).not.toContain("controller_profile");
    expect(keys(deriveEditionEnhancements({ game, edition: selected, controlProfiles: { base: false, editionSlugs: ["classic"] } }))).toContain("controller_profile");
  });
  it("does not advertise unavailable platforms or inactive editions", () => {
    expect(deriveEditionEnhancements({ game, edition: edition({ slug: "plain", platforms: ["Linux"] }) })).toEqual([]);
    expect(deriveEditionEnhancements({ game: { ...game, platforms: ["Linux"] }, edition: edition({ slug: "plain" }) })).toEqual([]);
    expect(deriveEditionEnhancements({ game, edition: edition({ slug: "plain", status: "archived" }) })).toEqual([]);
  });
});

function edition(partial: Partial<EnhancementEditionInput> & { slug: string }): EnhancementEditionInput {
  return {
    name: partial.slug,
    isDefault: false,
    virtual: false,
    installMethod: "playbound_installer",
    installConfig: {},
    status: "active",
    ...partial,
  };
}

describe("PlayBound Pulse", () => {
  const recipe = { enabled: true, kind: "direct-zip", url: "https://games.test/client.zip" } as const;
  const game: EnhancementGameInput = {
    slug: "solo", title: "Solo", platforms: ["Windows", "macOS", "Linux", "Web"],
    launchMethods: ["install"], launcherInstall: { ...recipe, urlLinux: "https://games.test/linux.zip" },
  };
  const pulse = (over: Partial<EnhancementGameInput> = {}, editions: EnhancementEditionInput[] = []) =>
    deriveGameEnhancements({ game: { ...game, ...over }, editions }).find(e => e.key === "pulse");
  const selected = edition({
    slug: "combined-arms", name: "Combined Arms", installConfig: { playbound_installer: recipe },
  });

  it("explains background limits without a price pitch on configured desktop builds, including solo games", () => {
    expect(pulse()).toMatchObject({ title: "PlayBound Pulse", platforms: ["Windows", "Linux"] });
    expect(pulse()?.detail).toMatch(/while you play.*downloads.*background tasks/i);
    expect(pulse()?.detail).not.toMatch(/\bfree\b/i);
    expect(pulse({ slug: "terraria", features: ["Multiplayer"] })?.detail).not.toMatch(/server|response times/i);
    expect(pulse({ slug: "openttd" })?.detail).toContain("public rooms hosted by PlayBound");
    expect(pulse({ platforms: ["Mac"], launcherInstall: { ...recipe, urlMac: "https://games.test/mac.zip" } })?.platforms).toEqual(["macOS"]);
    expect(summarizeCatalogEnhancements([game, game], new Map()).find(e => e.key === "pulse")?.count).toBe(1);
  });

  it("does not infer sessions from a pilot slug, mobile, browser or unconfigured install", () => {
    expect(pulse({ slug: "openarena", platforms: ["Web", "Android", "iOS"] })).toBeUndefined();
    expect(pulse({ launchMethods: ["browser"], browserPlayable: true })).toBeUndefined();
    expect(pulse({ launcherInstall: undefined })).toBeUndefined();
    expect(pulse({ launcherInstall: { ...recipe, enabled: false } })).toBeUndefined();
    expect(pulse({ launcherInstall: { enabled: true, kind: "external", url: "https://publisher.test" } })).toBeUndefined();
  });

  it.each(["openarena", "openra", "xonotic", "wolfenstein-enemy-territory"])("qualifies one-click selection for %s", slug => {
    const detail = pulse({ slug })?.detail;
    expect(detail).toContain("Play Online");
    expect(detail).toContain("compare response times");
    expect(detail).toContain(slug === "wolfenstein-enemy-territory" ? "public rooms hosted by PlayBound" : "compatible public servers");
  });

  it("scopes the game page and selected edition to their own installation and join support", () => {
    const parent = { ...game, slug: "openra", launcherInstall: undefined };
    const other = edition({ ...selected, slug: "other", name: "Other" });
    const feature = pulse(parent, [selected, other, { ...selected, name: "Retired", status: "deprecated" }]);
    expect(feature).toMatchObject({ editions: ["Combined Arms", "Other"], platforms: ["Windows"] });
    expect(feature?.detail).toContain("Play Online in Combined Arms");
    const forEdition = (edition: EnhancementEditionInput) =>
      deriveEditionEnhancements({ game: { ...game, slug: "openra" }, edition }).find(e => e.key === "pulse");
    expect(forEdition(selected)?.detail).toContain("compare response times");
    expect(forEdition(selected)?.editions).toBeUndefined();
    expect(forEdition(other)?.detail).toBe(ENHANCEMENT_COPY.pulse.pitch);
    expect(pulse({ slug: "openra" }, [{ ...other, isDefault: true }])?.detail).toBe(ENHANCEMENT_COPY.pulse.pitch);
    expect(forEdition({ ...selected, installConfig: {} })).toBeUndefined();
    expect(forEdition({ ...selected, installConfig: { playbound_installer: { kind: "unknown" } } })).toBeUndefined();
    expect(forEdition({ ...selected, platforms: ["Linux"] })).toBeUndefined();
    expect(forEdition({ ...selected, status: "coming_soon" })).toBeUndefined();
    expect(forEdition({ ...selected, installMethod: "browser" })).toBeUndefined();
    expect(forEdition({ ...selected, installMethod: "steam", installConfig: { steam: { appId: "123" } } })?.title).toBe("PlayBound Pulse");
  });
});

describe("launcher feature index", () => {
  it("matches the launcher's own registries (run npm run generate:launcher-feature-index)", () => {
    expect(launcherFeatureIndex).toEqual(collectLauncherFeatureIndex());
  });

  it("finds the launch fix modules in the launcher's registry", () => {
    const modules = launchFixModuleNames(path.resolve(process.cwd(), "../launcher"));
    expect(modules).toContain("exeResolution");
    expect(modules).not.toContain("catalogFixes");
  });
});

describe("deriveGameEnhancements", () => {
  it("does not mistake an old game slug for an edition's save support", () => {
    const legacySlug = launcherFeatureIndex.cloudSaves[0];
    const game = { slug: "parent-with-no-saves", title: "Parent" };
    const selected = edition({ slug: legacySlug });
    expect(keys(deriveGameEnhancements({ game, editions: [selected] }))).not.toContain("cloud_saves");
    selected.installConfig = { playbound_installer: { fixes: { saves: { win32: { path: "{installDir}/save", verified: "Fixture verified save location" } } } } };
    const enabled = deriveGameEnhancements({ game, editions: [selected] }).find(e => e.key === "cloud_saves");
    expect(enabled?.editions).toEqual([legacySlug]);
    expect(enabled?.platforms).toEqual(["Windows"]);
  });
  it("keeps a parent's save opt-out disabled when an edition has no override", () => {
    const game = { slug: launcherFeatureIndex.cloudSaves[0], title: "Parent", launcherInstall: { fixes: { saves: false } } as never };
    expect(keys(deriveGameEnhancements({ game, editions: [edition({ slug: launcherFeatureIndex.cloudSaves[1], isDefault: true })] }))).not.toContain("cloud_saves");
  });
  it("promotes catalog enhancements with platform scope and respects save opt-outs", () => {
    const game = { slug: "catalog-feature-test", title: "Catalog", launcherInstall: { enabled: true, kind: "direct-zip", fixes: {
      saves: { win32: { path: "{installDir}/saves", verified: "Restore verified on Windows" } },
      graphics: { linux: { wrapper: "dxvk", api: "d3d9", arch: "x86" } },
      compatibility: { darwin: { preferredRunners: ["crossover"] } },
      configs: [{ writer: "hardware-defaults", path: "{installDir}/settings.json", params: { format: "json", profiles: [{ label: "Low", values: {} }] } }],
    } } } as never;
    const enhancements = deriveGameEnhancements({ game });
    expect(keys(enhancements)).toContain("cloud_saves");
    expect(enhancements.find(e => e.key === "cloud_saves")?.platforms).toEqual(["Windows"]);
    expect(enhancements.find(e => e.key === "graphics_options")?.platforms).toEqual(["Linux"]);
    expect(enhancements.find(e => e.key === "compatibility_preset")?.platforms).toEqual(["macOS"]);
    expect(keys(enhancements)).toContain("hardware_defaults");
    expect(keys(deriveGameEnhancements({ game: { slug: launcherFeatureIndex.cloudSaves[0], title: "X", launcherInstall: { fixes: { saves: false } } as never } }))).not.toContain("cloud_saves");
  });
  it("claims nothing for a game the launcher does nothing special for", () => {
    expect(
      deriveGameEnhancements({ game: { slug: "no-such-game-xyz", title: "Nothing", features: [], tags: [] } })
    ).toEqual([]);
  });

  it("advertises cloud saves only for games with a confirmed save location", () => {
    const slug = launcherFeatureIndex.cloudSaves[0];
    expect(keys(deriveGameEnhancements({ game: { slug, title: "X" } }))).toContain("cloud_saves");
    expect(keys(deriveGameEnhancements({ game: { slug: "not-in-save-registry", title: "Y" } }))).not.toContain(
      "cloud_saves"
    );
  });

  it("names the edition when only one edition gets the enhancement", () => {
    const result = deriveGameEnhancements({
      game: { slug: "some-game", title: "Some Game" },
      editions: [
        edition({ slug: "official", name: "Official", isDefault: true, virtual: true }),
        edition({ slug: "classic", name: "Classic", installConfig: { playbound_installer: { needsDosBox: true } } }),
      ],
    });
    expect(result).toEqual([
      expect.objectContaining({ key: "runtime_setup", editions: ["Classic"], detail: expect.stringContaining("DOSBox") }),
    ]);
  });

  it("treats the default edition as the base game", () => {
    const [wrapper] = deriveGameEnhancements({
      game: { slug: "some-game", title: "Some Game" },
      editions: [
        edition({ slug: "official", isDefault: true, installConfig: { playbound_installer: { needsDirectDrawWrapper: true } } }),
      ],
    });
    expect(wrapper.key).toBe("graphics_wrapper");
    expect(wrapper.editions).toBeUndefined();
    expect(wrapper.platforms).toEqual(["Windows"]);
  });

  it("ignores archived editions", () => {
    expect(
      deriveGameEnhancements({
        game: { slug: "some-game", title: "Some Game" },
        editions: [edition({ slug: "old", status: "archived", installConfig: { playbound_installer: { needsDosBox: true } } })],
      })
    ).toEqual([]);
  });

  it("counts catalog fixes that change how the game runs, not install bookkeeping", () => {
    const withFix = deriveGameEnhancements({
      game: {
        slug: "some-game",
        title: "Some Game",
        launcherInstall: { enabled: true, kind: "direct-zip", fixes: { args: [{ add: ["-windowed"] }] } } as never,
      },
    });
    expect(keys(withFix)).toContain("launch_fixes");

    const bookkeepingOnly = deriveGameEnhancements({
      game: {
        slug: "some-game",
        title: "Some Game",
        launcherInstall: { enabled: true, kind: "direct-zip", fixes: { exeHint: "game.exe", modsDir: "mods" } } as never,
      },
    });
    expect(keys(bookkeepingOnly)).not.toContain("launch_fixes");
  });

  it("only promises a Mac install when a Mac build is in the recipe", () => {
    const mac = deriveGameEnhancements({
      game: { slug: "some-game", title: "Some Game", launcherInstall: { enabled: true, kind: "direct-zip", urlMac: "https://x/y.dmg" } as never },
    });
    expect(keys(mac)).toEqual(["mac_install"]);
    const disabled = deriveGameEnhancements({
      game: { slug: "some-game", title: "Some Game", launcherInstall: { enabled: false, kind: "direct-zip", urlMac: "https://x/y.dmg" } as never },
    });
    expect(disabled).toEqual([]);
  });

  it("shows PlayBound Controls only from a verified profile", () => {
    expect(
      keys(deriveGameEnhancements({ game: { slug: "some-game", title: "Some Game" }, controlProfiles: { base: false, editionSlugs: [] } }))
    ).toEqual([]);
    expect(
      keys(deriveGameEnhancements({ game: { slug: "some-game", title: "Some Game" }, controlProfiles: { base: true, editionSlugs: [] } }))
    ).toEqual(["controller_profile"]);
  });

  it("does not offer Connect for a game with only an official adapter", () => {
    expect(
      keys(deriveGameEnhancements({ game: { slug: "resident-evil", title: "Resident Evil", features: ["Multiplayer"] } }))
    ).not.toContain("multiplayer_connect");
  });

  it("counts each game once per enhancement", () => {
    const counts = countEnhancements([
      [{ key: "cloud_saves", title: "", detail: "" }],
      [
        { key: "cloud_saves", title: "", detail: "" },
        { key: "mac_install", title: "", detail: "" },
      ],
    ]);
    expect(counts.cloud_saves).toBe(2);
    expect(counts.mac_install).toBe(1);
    expect(counts.launch_fixes).toBe(0);
  });
});

describe("playing together", () => {
  afterEach(() => setCatalogIntegrations([]));

  it("never claims online multiplayer for a game that already had it", () => {
    const bf = { slug: "battlefield-1942-anthology", title: "Battlefield 1942", features: ["Multiplayer", "Dedicated Servers"] };
    expect(keys(deriveGameEnhancements({ game: bf }))).not.toContain("multiplayer_connect");
    setCatalogIntegrations([["battlefield-1942-anthology", { originalMultiplayer: "online" }]]);
    expect(keys(deriveGameEnhancements({ game: bf }))).not.toContain("multiplayer_connect");
  });

  it("shows online multiplayer when the catalog says the game shipped LAN-only or local", () => {
    setCatalogIntegrations([["holocure", { originalMultiplayer: "lan" }], ["x-men-arcade-remake", { originalMultiplayer: "local" }]]);
    const lan = deriveGameEnhancements({ game: { slug: "holocure", title: "HoloCure", features: ["Multiplayer"] } });
    const online = lan.find((e) => e.key === "multiplayer_connect");
    expect(online?.title).toBe("Online multiplayer");
    expect(online?.detail).toContain("LAN play only");
    const couch = deriveGameEnhancements({ game: { slug: "x-men-arcade-remake", title: "X-Men", features: ["Co-op"] } });
    expect(couch.find((e) => e.key === "multiplayer_connect")?.detail).toContain("streams");
  });

  it("does not say the feature was added by PlayBound", () => {
    for (const copy of Object.values(ENHANCEMENT_COPY)) expect(copy.title).not.toMatch(/added by/i);
  });

  it("highlights the party and free dedicated servers for hosted games", () => {
    const list = deriveGameEnhancements({
      game: { slug: "openttd", title: "OpenTTD", features: ["Multiplayer"], launcherInstall: { enabled: true, kind: "direct-zip" } as never },
    });
    expect(keys(list).slice(0, 2)).toEqual(["party", "dedicated_servers"]);
    expect(list[0].detail).toContain("free game servers");
    expect(list[0].detail).toContain("voice channel");
  });

  it("offers a party without promising a server when none is hosted", () => {
    const list = deriveGameEnhancements({
      game: { slug: "some-game", title: "Some Game", features: ["Multiplayer"], launcherInstall: { enabled: true, kind: "direct-zip" } as never },
    });
    expect(keys(list)).toEqual(["party"]);
    expect(list[0].detail).not.toContain("server");
  });

  it("respects a catalog party opt-out", () => {
    setCatalogIntegrations([["some-game", { party: { enabled: false } }]]);
    const list = deriveGameEnhancements({
      game: { slug: "some-game", title: "Some Game", features: ["Multiplayer"], launcherInstall: { enabled: true, kind: "direct-zip" } as never },
    });
    expect(keys(list)).not.toContain("party");
  });
});
