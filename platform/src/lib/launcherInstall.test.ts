import { describe, it, expect } from "vitest";
import { toLauncherCatalogEntry, LAUNCHER_INSTALL_KINDS } from "./launcherInstall";
import { launcherInstallBySlug } from "./data/launcherInstall";
import { ARENA_GAMEFILES_URL } from "./data/tesArenaAssets";
import handoffs from "./data/gameplayHandoffs.json";
import { launchFixesSchema } from "./launchFixes";

const base = {
  slug: "x",
  title: "X",
  tagline: "t",
  sizeMB: 100,
  art: { from: "#000", to: "#fff" },
};

describe("GOG catalog routes", () => {
  it.each([
    ["might-and-magic-4-5-world-of-xeen", "might_and_magic_6_limited_edition", "1207661233"],
    ["slipstream-5000", "slipstream_5000", "1207658953"],
  ])("matches the GOG product for %s without restoring a removed DOSBox fix", (slug, store, id) => {
    const url = "https://www.gog.com/en/game/" + store;
    const read = (fixes?: { gogDosBox?: boolean } | null, destination = url) => toLauncherCatalogEntry({
      ...base, slug,
      launcherInstall: { kind: "external", enabled: true, url: destination, fixes },
    });
    expect(read({ gogDosBox: true })).toMatchObject({
      gogPresenceId: id, fixes: { gogDosBox: true },
    });
    expect(read({ gogDosBox: true }, url + "_other")?.gogPresenceId).toBeUndefined();
    for (const removed of [undefined, null, {}, { gogDosBox: false }]) {
      expect(read(removed)?.fixes?.gogDosBox).not.toBe(true);
    }
  });

  it.each([
    ["simcity-2000", "simcity_2000_special_edition", "1207658969", true],
    ["syndicate-wars", "syndicate_wars", "1207659193", true],
    ["strike-commander", "strike_commander", "1207659195", true],
    ["x-com-ufo-defense", "xcom_ufo_defense", "1445250340", true],
    ["ninja-masters-haoh-ninpo-cho", "ninja_mastershaoh_ninpo_cho", "1400947825", false],
    ["shock-troopers", "shock_troopers", "1633815479", false],
    ["gangsters-organized-crime", "gangsters_organized_crime", "1207659108", false],
  ] as const)("selects the primary task only for the matching product %s", (slug, page, product, dos) => {
    const url = "https://www.gog.com/en/game/" + page;
    const read = (fixes?: { gogDosBox?: boolean } | null, destination = url) => toLauncherCatalogEntry({
      ...base, slug, launcherInstall: { kind: "external", enabled: true, url: destination, fixes },
    });
    expect(read()?.gogPresenceId).toBe(product);
    expect(Boolean(read()?.fixes?.gogDosBox)).toBe(dos);
    expect(read(null)?.fixes?.gogDosBox).toBeUndefined();
    expect(read({})?.fixes?.gogDosBox).toBeUndefined();
    expect(read({ gogDosBox: false })?.fixes?.gogDosBox).toBe(false);
    expect(read(undefined, url + "_other")?.gogPresenceId).toBeUndefined();
    expect(read(undefined, "steam://install/7760")?.fixes?.gogDosBox).toBeUndefined();
    expect(launchFixesSchema.parse({ gogDosBox: dos }).gogDosBox).toBe(dos);
  });
});

describe("Windows gameplay clients", () => {
  it.each(Object.entries(handoffs))("keeps %s presence separate from the launcher command", (slug, image) => {
    const launcherInstall = { enabled: true, kind: "external" as const, url: "https://example.com/", exeHint: "Launcher.exe" };
    const entry = toLauncherCatalogEntry({ ...base, slug, launcherInstall });
    expect(entry).toMatchObject({ gameplayClients: [image], probeGameplayClient: true, exeHint: "Launcher.exe" });
    const disabled = toLauncherCatalogEntry({ ...base, slug, launcherInstall: { ...launcherInstall, enabled: false } });
    expect(disabled?.probeGameplayClient).toBeUndefined();
    expect(disabled?.gameplayClients).toBeUndefined();
  });
  it("does not probe shared executable names or unrelated titles", () => {
    for (const slug of ["command-conquer-generals-zero-hour", "ark-survival-evolved", "other"]) {
      const entry = toLauncherCatalogEntry({ ...base, slug, launcherInstall: { enabled: true, kind: "external", url: "https://example.com/" } });
      expect(entry?.probeGameplayClient).toBeUndefined();
    }
  });
});

describe("owner-supplied installs", () => {
  it("tells the launcher to ask for an existing copy", () => {
    // Without requiresBaseDir reaching the launcher, an owner-supplied game
    // falls through to a normal install and fails with nothing to download.
    const entry = toLauncherCatalogEntry({
      ...base,
      launcherInstall: {
        enabled: true,
        kind: "locate-then-zip",
        requiresBaseDir: true,
        exeHint: "Freelancer",
      },
    });
    expect(entry.requiresBaseDir).toBe(true);
    expect(entry.kind).toBe("locate-then-zip");
  });

  it("omits the flag for ordinary downloads", () => {
    const entry = toLauncherCatalogEntry({
      ...base,
      launcherInstall: { enabled: true, kind: "direct-zip", url: "https://x.test/a.zip" },
    });
    expect(entry.requiresBaseDir).toBeUndefined();
  });

  it("recognises locate-then-zip as a valid kind", () => {
    expect(LAUNCHER_INSTALL_KINDS).toContain("locate-then-zip");
  });
});

describe("Steam prerequisites", () => {
  it("passes prerequisite metadata to the desktop launcher", () => {
    const prerequisites = [{ appId: "218", name: "Source SDK Base 2007" }];
    const entry = toLauncherCatalogEntry({
      ...base,
      launcherInstall: {
        enabled: true,
        kind: "direct-installer",
        url: "https://x.test/setup.exe",
        steamPrerequisites: prerequisites,
      },
    });
    expect(entry.steamPrerequisites).toEqual(prerequisites);
  });

  it("sends explicit clears so past requirements do not survive a refresh", () => {
    const entry = toLauncherCatalogEntry({
      ...base,
      launcherInstall: {
        enabled: true, kind: "direct-zip", url: "https://x.test/game.zip",
        steamPrerequisites: [], fixes: {},
      },
    });
    expect(entry.steamPrerequisites).toEqual([]);
    expect(entry.fixes).toEqual({});
  });

  it("configures GoldenEye: Source to wait for SDK Base 2007", () => {
    expect(launcherInstallBySlug["goldeneye-source"].steamPrerequisites).toEqual([
      { appId: "218", name: "Source SDK Base 2007" },
    ]);
    expect(launcherInstallBySlug["goldeneye-source"].exeHint).toBe("hl2|gesource_run");
  });
});

describe("commercial base games are never distributed", () => {
  // Freelancer is still Microsoft's copyright. PlayBound lists it for the
  // community mods built on it, so the recipe must locate a copy the player
  // already owns rather than download one.
  it("Freelancer asks for the player's own copy and downloads nothing", () => {
    const recipe = launcherInstallBySlug["freelancer"];
    expect(recipe).toBeDefined();
    expect(recipe.kind).toBe("locate-then-zip");
    expect(recipe.requiresBaseDir).toBe(true);
    expect(recipe.url ?? null).toBeNull();
  });

  it("Freelancer's recipe never points at an archive of the retail disc", () => {
    const recipe = launcherInstallBySlug["freelancer"];
    const serialised = JSON.stringify(recipe);
    expect(serialised).not.toMatch(/archive\.org/i);
    expect(serialised).not.toMatch(/Freelancer\.zip/i);
  });
});

describe("TES Arena freeware vs OpenTESArena", () => {
  it("installs extracted Bethesda 1.06 files, not the OpenTESArena engine", () => {
    const recipe = launcherInstallBySlug["tes-arena"];
    expect(recipe.kind).toBe("direct-zip");
    expect(recipe.exeHint).toBe("A.EXE");
    expect(recipe.needsDosBox).toBe(true);
    expect(recipe.fileName).toBe("Arena-1.06-GameFiles.zip");
    expect(recipe.url).toContain("Arena-1.06-GameFiles.zip");
    expect(recipe.kind).not.toBe("github-zip");
  });

  it("passes overlay dest through to the launcher catalog", () => {
    const entry = toLauncherCatalogEntry({
      ...base,
      slug: "tes-arena",
      launcherInstall: {
        enabled: true,
        kind: "github-zip",
        repo: "afritz1/OpenTESArena",
        assetPattern: "windows_x86-64\\.zip$",
        exeHint: "otesa.exe",
        unwrapSingleRoot: true,
        overlayUrl: ARENA_GAMEFILES_URL,
        overlayFileName: "Arena-1.06-GameFiles.zip",
        overlayDest: "data",
      },
    });
    expect(entry.unwrapSingleRoot).toBe(true);
    expect(entry.overlayDest).toBe("data");
    expect(entry.exeHint).toBe("otesa.exe");
  });

  it("passes needsDosBox through to the launcher catalog", () => {
    const entry = toLauncherCatalogEntry({
      ...base,
      launcherInstall: {
        enabled: true,
        kind: "direct-zip",
        url: "https://x.test/a.zip",
        needsDosBox: true,
      },
    });
    expect(entry.needsDosBox).toBe(true);
  });

  it("passes needsDotNetMajor through to the launcher catalog", () => {
    const entry = toLauncherCatalogEntry({
      ...base,
      launcherInstall: {
        enabled: true,
        kind: "github-zip",
        repo: "space-wizards/SS14.Launcher",
        needsDotNetMajor: 10,
      },
    });
    expect(entry.needsDotNetMajor).toBe(10);
  });
});

describe("first-party MMO launcher installs", () => {
  const expectedHosts: Record<string, RegExp> = {
    "albion-online": /(^|\.)albiononline\.com$/,
    "lord-of-the-rings-online": /(^|\.)lotro\.com$/,
    "guild-wars-2": /(^|\.)guildwars2\.com$/,
    "dc-universe-online": /(^|\.)daybreakgames\.com$/,
  };

  for (const [slug, officialHost] of Object.entries(expectedHosts)) {
    it(`${slug} downloads its publisher launcher without Steam`, () => {
      const recipe = launcherInstallBySlug[slug];
      expect(recipe).toBeDefined();
      expect(recipe.enabled).toBe(true);
      expect(recipe.kind).toBe("direct-installer");
      expect(recipe.url).toBeTruthy();
      expect(recipe.url).not.toMatch(/steam/i);
      expect(new URL(recipe.url!).hostname).toMatch(officialHost);
      expect(recipe.fileName).toMatch(/\.exe$/i);
      expect(recipe.knownExePaths?.length).toBeGreaterThan(0);
    });
  }
});

describe("multiplayer testing-wave installers", () => {
  const slugs = [
    "volleyball-legends",
    "c-dogs-sdl",
    "sven-co-op",
    "teeworlds",
    "assaultcube",
    "bzflag",
    "openclonk",
    "red-eclipse",
    "widelands",
    "warfork",
    "slapshot-rebound",
  ];

  it.each(slugs)("%s has an enabled Windows install path", (slug) => {
    const recipe = launcherInstallBySlug[slug];
    expect(recipe).toBeDefined();
    expect(recipe.enabled).toBe(true);
    expect(recipe.kind).toBeTruthy();
    expect(recipe.url || recipe.repo || recipe.steamAppId).toBeTruthy();
  });

  it("uses official store handoffs for account-managed games", () => {
    expect(launcherInstallBySlug["volleyball-legends"].url).toMatch(/RobloxPlayerInstaller\.exe/);
    expect(launcherInstallBySlug["sven-co-op"].url).toBe("steam://run/225840");
    expect(launcherInstallBySlug["slapshot-rebound"].url).toBe("steam://run/1173370");
  });

  it("installs the full Ye Guild Clerk release instead of opening its Linktree", () => {
    const recipe = launcherInstallBySlug["ye-guild-clerk"];
    expect(recipe.kind).toBe("external");
    expect(recipe.url).toBe("steam://run/3715020");
    expect(recipe.steamAppId).toBe("3715020");
  });

  it("installs Warfork anonymously without opening the Steam client", () => {
    const recipe = launcherInstallBySlug.warfork;
    expect(recipe.kind).toBe("steamcmd");
    expect(recipe.steamAppId).toBe("1136510");
    expect(recipe.url ?? null).toBeNull();
    expect(recipe.note).toMatch(/No Steam client or account required/i);
  });

  it("forwards urlMac and urlLinux to catalog entries", () => {
    const entry = toLauncherCatalogEntry({
      ...base,
      launcherInstall: {
        enabled: true,
        kind: "direct-zip",
        url: "https://x.test/win.zip",
        urlMac: "https://x.test/mac.dmg",
        urlLinux: "https://x.test/linux.tar.gz",
      },
    });
    expect(entry.url).toBe("https://x.test/win.zip");
    expect(entry.urlMac).toBe("https://x.test/mac.dmg");
    expect(entry.urlLinux).toBe("https://x.test/linux.tar.gz");
  });

  it("BombSquad ships desktop urlMac/urlLinux pins", () => {
    const recipe = launcherInstallBySlug.bombsquad;
    expect(recipe.url).toMatch(/BombSquad_Windows_1.8.0b3\.zip$/);
    expect(recipe.urlMac).toMatch(/BombSquad_Mac_1.8.0b3\.dmg$/);
    expect(recipe.urlLinux).toMatch(/BombSquad_Linux_x86_64_1.8.0b3\.tar\.gz$/);
  });

  it("AssaultCube uses OS-specific GitHub asset patterns including tar.bz2", () => {
    const recipe = launcherInstallBySlug.assaultcube;
    expect(recipe.assetPattern).toMatch(/\.exe/);
    expect(recipe.assetPatternMac).toMatch(/\.dmg/);
    expect(recipe.assetPatternLinux).toMatch(/tar\\.bz2/);
  });
});


describe("auto-update version for GitHub recipes", () => {
  const github = (li: Record<string, unknown>) =>
    toLauncherCatalogEntry({ ...base, launcherInstall: { enabled: true, kind: "github-zip", repo: "OpenRA/OpenRA", ...li } });

  it("publishes the probed release tag so the launcher has something to compare", () => {
    expect(github({ detectedVersion: "release-20250330" }).versionLabel).toBe("release-20250330");
  });
  it("prefers the probed tag over a stale hand-set label", () => {
    expect(github({ versionLabel: "v0.39.1", detectedVersion: "v0.40.4" }).versionLabel).toBe("v0.40.4");
  });
  it("ignores a branch name, which is not a version", () => {
    expect(github({ detectedVersion: "master" }).versionLabel).toBeUndefined();
  });
  it("leaves direct downloads on their own label", () => {
    const entry = toLauncherCatalogEntry({
      ...base,
      launcherInstall: { enabled: true, kind: "direct-zip", url: "https://example.com/a.zip", versionLabel: "1.0", detectedVersion: "2.0" },
    });
    expect(entry.versionLabel).toBe("1.0");
  });
});
