import { describe, expect, it } from "vitest";
import { editionUpdateSchema } from "@/lib/editionPayload";
import { baseInstalledFrom, baseReleaseSlugs, editionInstalledFrom, editionNeedsBase } from "./editionInstalled";
import { resolveInstallAction } from "./editionInstall";
import type { Edition } from "./editionTypes";

describe("edition install config", () => {
  const dlc = {
    gameSlug: "example", slug: "expansion", type: "official", name: "Expansion",
    shortDescription: "An expansion", description: "Extra missions", installMethod: "steam",
    installConfig: { steam: { appId: "456", baseAppId: "123" } },
  };

  it("keeps official Steam DLC separate from the required game in both directions", () => {
    const edition = editionUpdateSchema.parse(dlc) as Edition;
    expect(editionNeedsBase(edition)).toBe(true);
    expect(resolveInstallAction(edition)).toMatchObject({ href: "https://store.steampowered.com/app/456" });
    const base = { ...edition, slug: "steam", installConfig: { steam: { appId: "123" } } };
    expect(editionNeedsBase(base)).toBe(false);
    const names = baseReleaseSlugs([base, edition]);
    expect(baseInstalledFrom({ editionSlug: "expansion" }, names)).toBe(false);
    expect(baseInstalledFrom({ editionSlug: "steam" }, names)).toBe(true);
    expect(editionInstalledFrom({ editionSlug: "steam" }, edition)).toBe(false);
  });

  it.each([
    { isStandalone: true }, { isDefault: true }, { slug: "official" },
    { installConfig: { steam: { appId: "456", baseAppId: "456" } } },
    { installConfig: { steam: { appId: "456", baseAppId: "other" } } },
  ])("rejects conflicting DLC dependencies %j", invalid => {
    expect(editionUpdateSchema.safeParse({ ...dlc, ...invalid }).success).toBe(false);
  });

  it("preserves longer installer notes when editing an edition", () => {
    const note = "Installation instructions".padEnd(599, ".");
    const parsed = editionUpdateSchema.parse({
      gameSlug: "example", slug: "community", name: "Community", type: "community",
      shortDescription: "A patch", description: "One patch", installMethod: "playbound_installer",
      installConfig: { playbound_installer: { kind: "direct-zip", url: "https://example.org/game.zip", note } },
    });
    expect(parsed.installConfig?.playbound_installer?.note).toBe(note);
  });

  it("keeps per-platform GitHub asset patterns instead of stripping them", () => {
    const parsed = editionUpdateSchema.parse({
      gameSlug: "privateer-gemini-gold",
      slug: "openprivateer",
      name: "OpenPrivateer",
      shortDescription: "x",
      description: "x",
      type: "community",
      installMethod: "playbound_installer",
      installConfig: {
        playbound_installer: {
          kind: "github-zip",
          repo: "schlangz/openprivateer-project",
          assetPattern: "windows\.zip$",
          assetPatternLinux: "linux-x86_64\.zip$",
          assetPatternMac: "macos\.zip$",
        },
      },
    });
    const cfg = parsed.installConfig?.playbound_installer;
    expect(cfg?.assetPatternLinux).toBe("linux-x86_64\.zip$");
    expect(cfg?.assetPatternMac).toBe("macos\.zip$");
  });
});

describe("edition recipe parity with game recipes", () => {
  it("accepts every install-recipe field a game recipe can carry", async () => {
    const { launcherInstallSchema } = await import("@/lib/gamePayload");
    // Fields that describe site-side bookkeeping rather than how to install.
    const bookkeeping = new Set([
      "enabled", "autoUpdatePinned", "detectedVersion", "versionCheckStatus",
      "versionCheckNote", "lastVersionCheckAt", "needsDosBox",
    ]);
    const gameFields = Object.keys(launcherInstallSchema.shape).filter((k) => !bookkeeping.has(k));
    const sample: Record<string, unknown> = {
      kind: "github-zip", repo: "o/r", assetPattern: "a", assetPatternMac: "m", assetPatternLinux: "l",
      exeHint: "e", url: "https://x.test/a", urlMac: "https://x.test/m", urlMacX64: "https://x.test/mx",
      urlWinArm64: "https://x.test/wa", urlLinuxArm64: "https://x.test/la",
      urlLinux: "https://x.test/l", fileName: "f", fileNameMac: "mac.dmg", fileNameLinux: "linux.tar.gz", archiveInstallerName: "ai", uploadId: "u", versionLabel: "v", steamAppId: "123",
      steamPrerequisites: [{ appId: "1", name: "n" }], knownExePaths: ["k"], registryTitles: ["r"],
      installRoot: "i", connectArgs: ["c"], note: "n", overlayUrl: "https://x.test/o", overlayFileName: "of",
      launchArgs: ["-mod", "m"],
      checksumMd5: "a".repeat(32),
      addons: [{ id: "a", name: "A", url: "https://x.test/a.7z", fileName: "a.7z", sha256: "0".repeat(64), extract: true, reuse: true }],
      overlayDest: "od", unwrapSingleRoot: true, needsAdmin: true, needsDirectDrawWrapper: true, needsDotNetMajor: 8,
      fixes: { exeHint: "Game.exe", env: [{ name: "__COMPAT_LAYER", value: "HighDpiAware", platforms: ["win32"] }] },
    };
    const parsed = editionUpdateSchema.parse({
      gameSlug: "game-x", slug: "ed-x", name: "Name", shortDescription: "x", description: "x", type: "community",
      installMethod: "playbound_installer", installConfig: { playbound_installer: sample },
    }).installConfig?.playbound_installer as Record<string, unknown>;
    const dropped = gameFields.filter((k) => k in sample && parsed[k] === undefined);
    const untested = gameFields.filter((k) => !(k in sample));
    expect(dropped, `edition schema strips: ${dropped.join(", ")}`).toEqual([]);
    expect(untested, `add these to the parity sample: ${untested.join(", ")}`).toEqual([]);
    // The generated Official row overwrites the base fields in the launcher.
    // A game's fixes are read from the base at launch. Never persist a second
    // copy as an edition override, which could outlive a later removal.
    const { deriveVirtualEdition } = await import("./editions");
    const official = deriveVirtualEdition({
      slug: "game-x", launcherInstall: { enabled: true, ...sample },
    } as unknown as import("./data/types").Game).installConfig.playbound_installer;
    const { fixes, ...inherited } = sample;
    expect(fixes).toBeDefined();
    expect(official).toMatchObject(inherited);
    expect(official).not.toHaveProperty("fixes");
  });
});

it("reserves PlayBound names and slugs for reviewed bundles", () => {
  const base = { gameSlug: "example", slug: "community", name: "Community", type: "community",
    shortDescription: "A patch", description: "One patch", installMethod: "steam", installConfig: { steam: { appId: "123" } } };
  expect(editionUpdateSchema.safeParse(base).success).toBe(true);
  expect(editionUpdateSchema.safeParse({ ...base, slug: "playbound-patch" }).success).toBe(false);
  expect(editionUpdateSchema.safeParse({ ...base, name: "PlayBound Edition" }).success).toBe(false);
});

it("counts distinct curated mods in a PlayBound installer", () => {
  const valid = (bundledModSlugs: string[]) => editionUpdateSchema.safeParse({
    gameSlug: "example", slug: "playbound", name: "PlayBound Edition", type: "community",
    shortDescription: "A bundle", description: "Two mods", installMethod: "playbound_installer",
    installConfig: { playbound_installer: { kind: "github-zip", repo: "example/mods", bundledModSlugs } },
  }).success;
  expect(valid(["one", "one"])).toBe(false);
  expect(valid(["one", "two"])).toBe(true);
});

describe("owned-base mod recipes", () => {
  const recipe = {
    kind: "locate-then-zip", requiresBaseDir: true, overlayUrl: "https://example.test/mod.zip",
    baseRootDirs: ["Bin32", "FCData"], baseRootFiles: ["Bin32/Game.exe"], expectedPaths: ["Mods/Example", "Bin32/Game.exe"],
    extraOverlays: [{ url: "https://example.test/patch.rar", fileName: "patch.rar", dest: "Mods", checksumMd5: "0123456789abcdef0123456789abcdef", installerName: "Patch 1.1.exe" }],
  };
  const parse = (extra: Record<string, unknown> = {}) => editionUpdateSchema.safeParse({
    gameSlug: "game-x", slug: "ed-x", name: "Name", type: "community", installMethod: "playbound_installer",
    installConfig: { playbound_installer: { ...recipe, ...extra } },
  });

  it("keeps the base root, patches and expected files", () => {
    expect(parse().data?.installConfig.playbound_installer).toEqual(recipe);
  });

  it("refuses paths that leave the game folder and insecure patches", () => {
    for (const path of ["../other", "Mods/../../other", "C:\\Windows", "/etc", "\\\\server\\share"]) {
      expect(parse({ baseRootFiles: [path] }).success, path).toBe(false);
      expect(parse({ expectedPaths: [path] }).success, path).toBe(false);
      expect(parse({ extraOverlays: [{ url: "https://example.test/p.zip", dest: path }] }).success, path).toBe(false);
    }
    for (const path of ["", ".", "Mods/./Game.exe", "Bin32/"]) expect(parse({ baseRootFiles: [path] }).success).toBe(false);
    expect(parse({ baseCopySubdirs: ["Game - The Expansion/Data/Lobby Files"] }).success).toBe(true);
    for (const path of ["", ".", "Data/", "../Other", "C:\\Windows"]) expect(parse({ baseCopySubdirs: [path] }).success, path).toBe(false);
    expect(parse({ extraOverlays: [{ url: "http://example.test/p.zip" }] }).success).toBe(false);
    expect(parse({ extraOverlays: [{ url: "https://example.test/p.zip", installerName: "a\\b.exe" }] }).success).toBe(false);
  });
});

it("preserves OS downloads and rejects unsafe or incompatible publisher overrides", () => {
  const draft = (linux:string) => ({
    gameSlug:"game-x",slug:"publisher",type:"official",name:"Publisher",shortDescription:"x",description:"x",
    installMethod:"official_download",
    installConfig:{official_download:{url:"https://publisher.test",platformUrls:{linux,macos:"https://publisher.test/app.dmg"}}},
  });
  const value = draft("https://publisher.test/download?id=64");
  expect(editionUpdateSchema.parse(value).installConfig?.official_download?.platformUrls)
    .toEqual(value.installConfig.official_download.platformUrls);
  for (const bad of ["javascript:alert(1)","https://u:p@publisher.test/","https://publisher.test/win.exe","http://publisher.test"]) {
    expect(editionUpdateSchema.safeParse(draft(bad)).success).toBe(false);
  }
});
