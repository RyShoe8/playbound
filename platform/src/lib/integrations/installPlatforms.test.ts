import { describe, expect, it } from "vitest";
import { checkInstallPlatforms, desktopRecipeVerdict } from "./installPlatforms";

describe("checkInstallPlatforms", () => {
  it("counts the configured Source SDK mod route on its supported desktop platforms only", () => {
    const game = { slug: "pre-fortress-2", platforms: ["Windows", "Linux"] };
    const fixes = { sourceSdk2013Mod: "pf2", requiresSteam: true };
    const recipe = { enabled: true, kind: "external", url: "https://prefortress.com/download/", fixes };
    const routes = checkInstallPlatforms({ ...game, launcherInstall: recipe });
    expect(routes.map(r => r.status)).toEqual(["live", "live"]);
    expect(routes.every(r => r.detail.includes("previous2021"))).toBe(true);
    expect(desktopRecipeVerdict(recipe, "macos")?.status).toBe("todo");
    expect(desktopRecipeVerdict({ ...recipe, steamAppId: "243750" }, "windows")?.status).toBe("failed");
    expect(desktopRecipeVerdict({ ...recipe, fixes: { sourceSdk2013Mod: "../pf2" } }, "linux")?.status).toBe("failed");
    expect(desktopRecipeVerdict({ ...recipe, fixes: undefined }, "linux")?.detail).not.toContain("previous2021");
  });
  it("counts only reviewed original-media ports on their pinned desktop platforms", () => {
    const game = { slug: "the-legend-of-dragoon", platforms: ["PlayStation"] };
    const port = { gameSlug: game.slug, name: "Severed Chains", platforms: ["Windows", "macOS", "Linux"],
      status: "active", visibility: "public", verified: true, verificationLevel: "install_verified",
      installMethod: "external_installer" };
    const publisher = { url: "https://legendofdragoon.org/projects/severed-chains/" };
    const targets = ["win32", "darwin", "linux"].map(platform => ({
      platform, arch: "x64", mainClass: "legend.game.Main", digest: "a".repeat(64),
    }));
    const rule = { originalMedia: true, jar: "game.jar", javaMajor: 25, targets };
    const check = (javaClasspath: unknown, ed = {}, installer = {}, external = {}) =>
      checkInstallPlatforms(game, [{ ...port, ...ed, installConfig: {
        external_installer: { ...publisher, ...external },
        playbound_installer: { fixes: { javaClasspath }, ...installer },
      } }]);
    expect(check(rule).every(p => p.status === "live" && p.locateOnly)).toBe(true);
    expect(check({ ...rule, targets: targets.slice(1) }).map(p => p.status)).toEqual(["todo", "live", "live"]);
    for (const rows of [check(null), check({ ...rule, targets: [...targets, targets[0]] }),
      check({ ...rule, originalMedia: false }), check({ ...rule, jar: "../wrong.jar" }),
      check(rule, { verified: false }), check(rule, { verificationLevel: "deprecated" }),
      check(rule, {}, { requiresBaseDir: true }), check(rule, {}, {}, { requiredGameSlug: game.slug }),
      check(rule, {}, {}, { url: "http://legendofdragoon.org/" })]) {
      expect(rows).toHaveLength(3);
      expect(rows.some(p => p.status === "live")).toBe(false);
    }
  });

  it("recognizes only a matching Linux GOG launcher and respects a disabled platform path", () => {
    const urlLinux = "https://www.gog.com/en/game/flatout_2";
    const paths = ["%HOME%/GOG Games/FlatOut 2/start.sh"];
    const recipe = { url: "goggalaxy://openGameView/1207660523", kind: "external", urlLinux };
    const check = (extraExePaths: unknown, url = urlLinux) => desktopRecipeVerdict({
      ...recipe, urlLinux: url, fixes: { extraExePaths },
    }, "linux")?.status;
    expect(check({linux: paths})).toBe("live");
    expect(check({default: paths, linux: []})).toBe("todo");
    expect(check({linux: paths}, "https://www.gog.com/en/game/slipstream_5000")).toBe("todo");
    expect(check({linux: paths}, "https://example.org/")).toBe("todo");
    expect(check({darwin: paths})).toBe("todo");
    expect(check(["%HOME%/GOG Games/../start.sh", "start.sh", "%HOME%/GOG Games/*/start.sh"])).toBe("todo");
    expect(desktopRecipeVerdict({ ...recipe, fixes: { extraExePaths: { linux: paths } } }, "windows")?.status).toBe("todo");
  });
  it("uses the selected bundle paths only on the matching desktop platform", () => {
    const url = "https://www.gog.com/en/game/syndicate_wars";
    const bundle = "/Applications/Syndicate Wars™.app";
    const check = (paths: unknown, os: "windows" | "macos" | "linux" = "macos") =>
      desktopRecipeVerdict({ kind: "external", url, fixes: { extraExePaths: paths } }, os)?.status;
    expect(check({darwin:[bundle]})).toBe("live");
    expect(check({default:["%HOME%" + bundle]})).toBe("live");
    expect(check({default:[bundle],darwin:[]})).toBe("todo");
    expect(check({win32:[bundle]})).toBe("todo");
    expect(check({darwin:[bundle]},"windows")).toBe("todo");
    expect(check({darwin:[bundle]},"linux")).toBe("todo");
    expect(check(["Files.app", "/Applications/../Other.app", "/Applications/*/Foo.app"])).toBe("todo");
    expect(check(undefined)).toBe("todo");
  });
  it("recognizes GOG manifest detection only for the configured Windows product", () => {
    const recipe = { enabled: true, kind: "external", url: "https://www.gog.com/en/game/strike_commander" };
    const game = { slug: "strike-commander", platforms: ["Windows", "Linux"], launcherInstall: recipe };
    const [windows, linux] = checkInstallPlatforms(game);
    expect(windows.status).toBe("live");
    expect(windows.detail).toContain("product ID");
    expect(linux.status).not.toBe("live");
    expect(checkInstallPlatforms({ ...game, slug: "unrelated" })[0].status).toBe("todo");
    expect(checkInstallPlatforms({ ...game, launcherInstall: { ...recipe, enabled: false } })[0].status).not.toBe("live");
    expect(checkInstallPlatforms({ ...game, launcherInstall: { ...recipe, url: recipe.url + "_other" } })[0].status).toBe("todo");
  });

  it("distinguishes the GOG storefront from Steam library detection", () => {
    const recipe = { enabled: true, kind: "external", steamAppId: "7760", url: "https://www.gog.com/en/game/xcom_ufo_defense" };
    const verdict = desktopRecipeVerdict(recipe, "windows");
    expect(verdict?.detail).toContain("Install through GOG");
    expect(verdict?.detail).toContain("Steam library detection");
    expect(desktopRecipeVerdict({ ...recipe, url: "steam://install/7760" }, "windows")?.detail).toContain("Install through Steam");
  });
  it("counts only the explicit Windows cartridge locator for Hind Strike", () => {
    const game = {slug:"hindstrike-homebrew-retroarch", platforms:["Windows","Linux"], launcherInstall:{enabled:true,kind:"external"}};
    const [win, linux] = checkInstallPlatforms(game);
    expect(win).toMatchObject({status:"live",locateOnly:true,detail:expect.stringContaining("Snes9x")});
    expect(linux.status).not.toBe("live");
    expect(checkInstallPlatforms({...game,launcherInstall:{...game.launcherInstall,url:"https://example.org/store"}})[0].locateOnly).not.toBe(true);
    expect(checkInstallPlatforms({...game,launcherInstall:{enabled:false,kind:"external"}})[0].status).not.toBe("live");
  });

  it("explains the missing Unknown Horizons Mac release until a Mac build is configured", () => {
    const game = {slug:"unknown-horizons",platforms:["macOS"],launcherInstall:{
      enabled:true,kind:"direct-installer",url:"https://github.com/unknown-horizons/unknown-horizons/releases/download/2019.1/setup.exe"
    }};
    expect(checkInstallPlatforms(game)[0]).toMatchObject({status:"blocked",detail:expect.stringContaining("2014.1")});
    expect(checkInstallPlatforms({...game,launcherInstall:{...game.launcherInstall,urlMac:"https://download.test/game.dmg"}})[0].status).toBe("live");
  });
  it("counts Mr. Boom's active managed core on the edition's desktop platforms only", () => {
    const game = {slug:"mrboom",platforms:["macOS","Linux","Windows"]};
    const ed = {name:"Mr. Boom",slug:"retroarch",status:"active"};
    const routes = checkInstallPlatforms(game,[ed]);
    expect(routes.map(r => r.status)).toEqual(["live","live","live"]);
    expect(routes.every(r => r.source === "ManagedRetroArch")).toBe(true);
    for (const other of [{...ed,slug:"official"},{...ed,status:"archived"},{...ed,virtual:true},
      {...ed,visibility:"hidden"},{...ed,installConfig:{playbound_installer:{enabled:false}}}]) {
      expect(checkInstallPlatforms(game,[other]).some(r=>r.status==="live")).toBe(false);
    }
    expect(checkInstallPlatforms({...game,slug:"other"},[ed]).some(r=>r.status==="live")).toBe(false);
    expect(checkInstallPlatforms(game,[{...ed,platforms:["Windows"]}]).filter(r=>r.status==="live").map(r=>r.platform)).toEqual(["windows"]);
  });
  it("distinguishes supported source layouts from general repository links",()=>{
    for(const [slug,url] of [["openage","https://github.com/SFTtech/openage/blob/v0.6.0/doc/building.md"],["carnage3d","https://github.com/codenamecpp/carnage3d/releases/tag/test_4"]]) {
      const game={slug,platforms:["Linux","macOS"],launcherInstall:{enabled:true,kind:"external",url}};
      expect(checkInstallPlatforms(game).every(r=>r.detail.includes("Manual build"))).toBe(true);
      expect(checkInstallPlatforms({...game,slug:"other"}).every(r=>r.status==="todo")).toBe(true);
    }
  });
  it("recognizes the exact Baseball 9 Google Play Games route, not the generic store", () => {
    const game = {slug:"baseball-9",platforms:["Windows"],launcherInstall:{enabled:true,kind:"external",url:"https://play.google.com/pc-store/games/details?id=us.kr.baseballnine"}};
    expect(checkInstallPlatforms(game)[0].detail).toContain("shortcut");
    expect(checkInstallPlatforms({...game,slug:"other"})[0].status).toBe("todo");
    game.launcherInstall.url+="2";
    expect(checkInstallPlatforms(game)[0].status).toBe("todo");
  });
  it("recognizes launcher-expanded Linux home paths, excluding app bundles", () => {
    const recipe = { kind: "external", url: "https://www.vintagestory.at/" };
    expect(desktopRecipeVerdict({ ...recipe, knownExePaths: ["~/.local/share/vintagestory/Vintagestory"] }, "linux")?.status).toBe("live");
    expect(desktopRecipeVerdict({ ...recipe, knownExePaths: ["~/Applications/Vintagestory.app"] }, "linux")?.status).toBe("todo");
  });
  it("recognizes a Linux Steam override without replacing the Windows installer", () => {
    const recipe = { kind: "direct-installer", url: "https://publisher.example/game.msi", urlLinux: "https://store.steampowered.com/app/230410/Warframe/" };
    expect(desktopRecipeVerdict(recipe, "linux")?.detail).toContain("Steam");
    expect(desktopRecipeVerdict(recipe, "windows")?.detail).toBe("direct-installer download");
  });
  it("labels Linux Flathub packages with their prerequisite", () => {
    expect(desktopRecipeVerdict({ kind: "direct-installer", url: "https://publisher.example/setup.exe", urlLinux: "https://dl.flathub.org/repo/appstream/org.hedgewars.Hedgewars.flatpakref" }, "linux")?.detail).toContain("requires Flatpak");
  });
  it("recognizes mobile browser games without inventing store installations", () => {
    const game = { platforms: ["Android", "iOS"], website: "https://publisher.example/play", launchMethods: ["browser", "install"] };
    expect(checkInstallPlatforms(game).map((r) => r.status)).toEqual(["live", "live"]);
    expect(checkInstallPlatforms({ ...game, website: "" }).every((r) => r.status === "failed")).toBe(true);
  });

  it("uses the install endpoint's Steam website fallback but respects a disabled recipe", () => {
    const game = { platforms: ["Windows", "macOS", "Linux"], website: "https://store.steampowered.com/app/214340" };
    expect(checkInstallPlatforms(game).every((r) => r.status === "live")).toBe(true);
    expect(checkInstallPlatforms({ ...game, launcherInstall: { enabled: false, kind: "external" } }).every((r) => r.status === "failed")).toBe(true);
  });

  it("recognizes shared DOS data but not a Windows installer that declares DOSBox", () => {
    const recipe = { kind: "direct-zip", needsDosBox: true, url: "https://publisher.example/dos.zip" };
    expect(desktopRecipeVerdict(recipe, "macos")?.status).toBe("live");
    expect(desktopRecipeVerdict(recipe, "linux")?.status).toBe("live");
    expect(desktopRecipeVerdict({ ...recipe, kind: "direct-installer" }, "linux")?.status).toBe("failed");
  });

  it("recognizes configured emulator images without treating arbitrary ZIPs as ROMs", () => {
    expect(desktopRecipeVerdict({ kind: "itch-zip", url: "https://example.itch.io/game", fileName: "game.adf" }, "linux")?.status).toBe("live");
    expect(desktopRecipeVerdict({ kind: "direct-zip", url: "https://publisher.example/game.zip", knownExePaths: ["game.neo"] }, "macos")?.status).toBe("live");
    expect(desktopRecipeVerdict({ kind: "direct-zip", url: "https://publisher.example/game.zip", exeHint: "game.neo|game.exe" }, "macos")?.status).toBe("failed");
  });

  it("labels an explicit Windows compatibility route without claiming a native build", () => {
    const verdict = desktopRecipeVerdict({ kind: "direct-zip", url: "https://publisher.example/windows.zip", urlLinux: "https://publisher.example/windows.zip", fixes: { compatibility: { linux: { preferredRunners: ["proton", "wine"] } } } }, "linux");
    expect(verdict?.status).toBe("live");
    expect(verdict?.detail).toContain("compatible runner must be installed");
  });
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

  it("counts a GitHub release without a per-OS pattern as live", () => {
    expect(desktopRecipeVerdict({ enabled: true, kind: "github-zip", repo: "a/b" }, "linux")?.status).toBe("live");
    expect(desktopRecipeVerdict({ enabled: true, kind: "github-zip", repo: "a/b", assetPatternLinux: "linux" }, "linux")?.status).toBe("live");
    expect(desktopRecipeVerdict({ enabled: true, kind: "github-jar", repo: "a/b" }, "macos")?.status).toBe("live");
  });

  it("requests detection review for an external handoff without hints, rather than calling it broken", () => {
    const [win] = checkInstallPlatforms({ platforms: ["Windows"], launcherInstall: { enabled: true, kind: "external", url: "https://x" } });
    expect(win.status).toBe("todo");
    expect(win.detail).toMatch(/detection/);
  });

  it("recognizes purchased Steam installations on each claimed desktop platform", () => {
    const rows = checkInstallPlatforms({ platforms: ["Windows", "macOS", "Linux"], launcherInstall: { kind: "external", url: "https://store.steampowered.com/app/123/example/" } });
    expect(rows.every((r) => r.status === "live" && /purchase/.test(r.detail))).toBe(true);
  });

  it("recognizes GOG detection hints without pretending an unconfigured Linux install is detected", () => {
    const rows = checkInstallPlatforms({ platforms: ["Windows", "Linux"], launcherInstall: { kind: "external", url: "https://www.gog.com/en/game/example", exeHint: "Game.exe" } });
    expect(rows.map((r) => r.status)).toEqual(["live", "todo"]);
  });

  it("does not count a Windows-only store edition for macOS", () => {
    const rows = checkInstallPlatforms({ platforms: ["Windows", "macOS"] }, [{ name: "Steam", platforms: ["Windows"], installMethod: "steam", installConfig: { steam: { appId: "123" } } }]);
    expect(rows.map((r) => r.status)).toEqual(["live", "failed"]);
  });

  it("detects Steam editions on Mac and Linux but keeps GOG handoff-only records under review", () => {
    const [mac, linux] = checkInstallPlatforms({ platforms: ["macOS", "Linux"] }, [{ name: "Steam", installMethod: "steam", installConfig: { steam: { appId: "123" } } }]);
    expect([mac.status, linux.status]).toEqual(["live","live"]);
    expect(mac.detail).toMatch(/library detection/);
    const [gog] = checkInstallPlatforms({ platforms: ["Windows"] }, [{ name: "GOG", installMethod: "gog", installConfig: { gog: { productUrl: "https://www.gog.com/en/game/example" } } }]);
    expect(gog.status).toBe("todo");
    expect(gog.detail).toMatch(/purchase\/install handoff/);
  });

  it("does not require desktop installers for browser-only games", () => {
    expect(checkInstallPlatforms({ platforms: ["Windows", "macOS", "Linux", "Web"], browserPlayable: true, launchMethods: ["browser"] }).every((r) => r.status === "live")).toBe(true);
    expect(checkInstallPlatforms({ platforms: ["Linux"], browserPlayable: true, launchMethods: ["browser", "install"] })[0].status).toBe("failed");
  });

  it("does not count an Android edition link as an iOS installation", () => {
    const rows = checkInstallPlatforms({ platforms: ["Android", "iOS"] }, [{ name: "Mobile", installMethod: "mobile_store", installConfig: { mobile_store: { androidUrl: "https://play.google.com/store/apps/details?id=test" } } }]);
    expect(rows.map((r) => r.status)).toEqual(["live", "failed"]);
  });

  it("keeps disabled recipes and empty store identifiers incomplete", () => {
    expect(checkInstallPlatforms({ platforms: ["Windows"], launcherInstall: { enabled: false, kind: "external", url: "steam://install/123" } }, [{ name: "Steam", installMethod: "steam", installConfig: { steam: {} } }])[0].status).toBe("failed");
    expect(desktopRecipeVerdict({ kind: "external" }, "windows")?.status).toBe("failed");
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

it("uses an explicit Linux Flatpak before the base Windows store handoff", () => {
  const recipe = { kind: "external", url: "https://example.org/", urlLinux:"https://dl.flathub.org/repo/appstream/org.srb2.SRB2.flatpakref" };
  expect(desktopRecipeVerdict(recipe, "linux")?.detail).toContain("Flatpak");
  expect(desktopRecipeVerdict(recipe, "windows")?.status).toBe("failed");
});

it("rejects placeholder handoffs even when an executable hint or Steam ID is set", () => {
  const external = { kind: "external", steamAppId: "63200", exeHint: "mnc.exe" };
  for (const url of ["https://example.com", "https://www.EXAMPLE.net./demo", "invalid", "javascript:void(0)", "file:///tmp/setup"]) {
    expect(desktopRecipeVerdict({ ...external, url }, "windows")?.status).toBe("failed");
  }
  expect(desktopRecipeVerdict({ ...external, url: "steam://install/63200" }, "windows")?.status).toBe("live");
  const game = { platforms: ["Windows"], launcherInstall: { ...external, url: "https://example.com/" } };
  expect(checkInstallPlatforms(game, [{ name: "Steam", installMethod: "steam", installConfig: { steam: { appId: "63200" } } }])[0].source).toBe("edition installConfig.steam");
});
