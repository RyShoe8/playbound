import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LAUNCH_FIX_WRITERS, launchFixesSchema } from "@/lib/launchFixes";
import { launcherInstallSchema, toPayloadLauncherInstall } from "@/lib/gamePayload";
import { toLauncherCatalogEntry, type LauncherInstall } from "@/lib/launcherInstall";

// This cross-project fixture is needed only when tests run from the full repo.
// Vercel type-checks platform in isolation, without the launcher directory.
const migrated: Record<string, unknown> = JSON.parse(
  readFileSync(resolve(__dirname, "../../../launcher/services/launchFixes/catalogFixes.migrated.json"), "utf8"),
);

describe("launch fixes", () => {
  it("keeps Source SDK detection scoped to a single mod directory", () => {
    const fixes = { sourceSdk2013Mod: "pf2", requiresSteam: true };
    const launcherInstall = { enabled: true, kind: "external", url: "https://prefortress.com/download/", fixes } as const;
    const input = { slug: "pre-fortress-2", title: "Pre-Fortress 2", tagline: "", sizeMB: 1, art: { from: "#000", to: "#fff" } };
    expect(toLauncherCatalogEntry({ ...input, launcherInstall }).fixes).toEqual(fixes);
    expect(launchFixesSchema.parse(fixes)).toEqual(fixes);
    expect(launchFixesSchema.parse({ sourceSdk2013Mod: false })).toEqual({ sourceSdk2013Mod: false });
    for (const value of ["../pf2", "-game", "pf2/bin", "pf2 +quit", "pf2.exe", "pf2\n", true]) {
      expect(launchFixesSchema.safeParse({ sourceSdk2013Mod: value }).success).toBe(false);
    }
  });
  it("round-trips a Steam client requirement only on selected platforms", () => {
    const fixes = { requiresSteam: { win32: true, linux: false }, exeHint: "Game.exe" };
    const launcherInstall = { enabled: true, kind: "direct-zip", fixes } as const;
    const input = { slug: "sample", title: "Sample", tagline: "", sizeMB: 1, art: { from: "#000", to: "#fff" } };
    expect(toLauncherCatalogEntry({ ...input, launcherInstall }).fixes).toEqual(fixes);
    expect(launchFixesSchema.parse(fixes)).toEqual(fixes);
    expect(launchFixesSchema.parse({ requiresSteam: false })).toEqual({ requiresSteam: false });
    for (const invalid of ["yes", { windows: true }, { linux: "false" }]) {
      expect(launchFixesSchema.safeParse({ requiresSteam: invalid }).success).toBe(false);
    }
  });
  it("requests Kickstart only for the Amiga disk and respects catalog overrides", () => {
    const input = { title: "1942", tagline: "", sizeMB: 1, art: { from: "#000", to: "#fff" } };
    const recipe = { enabled: true, kind: "direct-zip" } as const;
    const entry = (slug: string, launcherInstall: LauncherInstall = recipe) =>
      toLauncherCatalogEntry({ ...input, slug, launcherInstall });
    expect(launchFixesSchema.parse(entry("1942").fixes)).toEqual({ amigaKickstart: "1.3" });
    expect(entry("battlefield-1942-anthology").fixes).toBeNull();
    expect(entry("1942", { ...recipe, fixes: null }).fixes).toBeNull();
    expect(entry("1942", { ...recipe, fixes: {} }).fixes).toEqual({});
    expect(entry("1942", { ...recipe, fixes: { exeHint: "disk.adf" } }).fixes)
      .toEqual({ amigaKickstart: "1.3", exeHint: "disk.adf" });
    expect(entry("1942", { ...recipe, fixes: { amigaKickstart: "aros" } }).fixes).toEqual({ amigaKickstart: "aros" });
  });
  it("validates credential-safe JSON leaf projections and their old-client gate", () => {
    const rule = { file: 'config.json', fields: [{ path: ['campaign', 'level'], type: 'number' }] };
    const filter = { directory: { requires: 'json-fields', path: '%HOME%/game' }, files: ['config.json'], jsonFields: [rule] };
    const accepts = (path: unknown) => launchFixesSchema.safeParse({ saves: { path, verified: 'Source review; not gameplay tested' } }).success;
    expect(accepts(filter)).toBe(true);
    for (const change of [{ directory: '%HOME%/game' }, { directory: { requires: 'quake-cvars', path: '%HOME%/game' } },
      { files: ['*.json'] }, { jsonFields: [] }, { jsonFields: [rule, rule] },
      { jsonFields: [{ ...rule, fields: [{ path: ['*'], type: 'number' }] }] },
      { jsonFields: [{ ...rule, fields: [{ path: ['__proto__'], type: 'string' }] }] },
      { jsonFields: [{ ...rule, fields: [{ path: ['campaign'], type: 'object' }] }] },
      { jsonFields: [{ ...rule, fields: [{ path: ['campaign'], type: 'number' }, ...rule.fields] }] },
      { jsonFields: [{ ...rule, fields: [...rule.fields, { path: ['campaign'], type: 'number' }] }] },
      { xml: [{ file: 'config.json', element: 'x', attributes: [{ name: 'x', value: '' }] }] },
    ]) expect(accepts({ ...filter, ...change })).toBe(false);
  });
  it("accepts safe nested marker paths and rejects ambiguous or escaping segments", () => {
    const accepts = (marker: string) => launchFixesSchema.safeParse({ saves: {
      path: { ancestor: "{exeDir}", marker, child: "storage", maxParents: 2 }, verified: "Source review; not gameplay tested",
    } }).success;
    expect(accepts("assets/packed.pak")).toBe(true);
    expect(accepts("assets\\packed.pak")).toBe(true);
    expect(accepts("game.exe")).toBe(true);
    for (const marker of ["", ".", "..", "../packed.pak", "assets/../packed.pak", "assets/./packed.pak", "/assets/packed.pak",
      "assets//packed.pak", "assets/", "assets\\\\packed.pak", "C:/packed.pak", "assets/*.pak", "assets/pack?.pak", "assets/\0pak", "a".repeat(251),
      "assets/[packed].pak", "assets/{packed}.pak", "assets./packed.pak", "assets /packed.pak", "assets/packed.pak.", "assets/packed.pak "]) {
      expect(accepts(marker), marker).toBe(false);
    }
    const acceptsChild = (child: string) => launchFixesSchema.safeParse({ saves: {
      path: { ancestor: "{exeDir}", marker: "game.exe", child }, verified: "Source review; not gameplay tested",
    } }).success;
    expect(acceptsChild(".")).toBe(true);
    for (const child of ["..", "./saves", "saves/.", "saves/./slot", "saves/../slot", ".//", ""]) expect(acceptsChild(child)).toBe(false);
  });
  it("gates Quake projections and native roots with exact non-nested capabilities", () => {
    const rule = { file: "q3config.cfg", names: ["g_spScores1", "g_spAwards"] };
    const filter = { directory: { requires: "quake-cvars", path: "%APPDATA%/OpenArena/baseoa" }, files: [rule.file], quakeCvars: [rule] };
    const accepts = (path: unknown) => launchFixesSchema.safeParse({ saves: { path, verified: "Source and synthetic tests; not gameplay tested" } }).success;
    expect(accepts(filter)).toBe(true);
    for (const requires of ["native-runtime", "quake-cvars"]) {
      for (const path of ["%HOME%/game", { ancestor: "{exeDir}", marker: "game.exe", child: "saves" },
        { preferExisting: ["%HOME%/old"], defaultRoot: "%HOME%/new", child: "saves" }]) {
        expect(accepts({ directory: { requires, path }, files: ["save.dat"] })).toBe(true);
      }
    }
    for (const directory of ["%APPDATA%/OpenArena/baseoa", { requires: "native-runtime", path: "%HOME%/game" },
      { requires: "unknown", path: "%HOME%/game" }, { requires: "quake-cvars", path: { requires: "native-runtime", path: "%HOME%/game" } }]) {
      expect(accepts({ ...filter, directory })).toBe(false);
    }
    for (const quakeCvars of [[], [{ ...rule, names: [] }], [{ ...rule, names: ["g_spAwards", "G_SPAWARDS"] }],
      [{ ...rule, names: ["g_sp*"] }], [{ ...rule, file: "*.cfg" }], [rule, rule]]) {
      expect(accepts({ ...filter, quakeCvars })).toBe(false);
    }
    expect(accepts({ ...filter, files: ["*.cfg"] })).toBe(false);
    expect(accepts({ ...filter, xml: [{ file: rule.file, element: "player", attributes: [{ name: "token", value: "" }] }] })).toBe(false);
  });
  it("validates preferred user roots with an explicit fresh-install default", () => {
    const selector = { preferExisting: ["%HOME%/Documents/triplea"], defaultRoot: "%HOME%/triplea", child: "savedGames" };
    const parse = (directory: unknown) => launchFixesSchema.safeParse({ saves: { path: { directory, files: ["**/*.tsvg"] }, verified: "Fixture save location" } }).success;
    expect(parse(selector)).toBe(true);
    for (const change of [{ preferExisting: [] }, { preferExisting: "root" }, { defaultRoot: "" }, { child: "../outside" }, { child: "*" }, { child: "a\\b" }]) expect(parse({ ...selector, ...change })).toBe(false);
  });
  it("validates bounded executable ancestor selectors", () => {
    const selector = { ancestor: "{exeDir}", marker: "fsgame.ltx", child: "appdata/savedgames", maxParents: 2 };
    const parse = (value: unknown) => launchFixesSchema.safeParse({ saves: { path: { directory: value, files: ["**/*"] }, verified: "Fixture save location" } }).success;
    expect(parse(selector)).toBe(true);
    for (const change of [{ ancestor: "{installDir}" }, { marker: "../fsgame.ltx" }, { marker: "*" }, { child: "../outside" }, { maxParents: 5 }, { maxParents: 1.5 }]) expect(parse({ ...selector, ...change })).toBe(false);
  });
  it("validates filtered paths and XML redaction rules", () => {
    const saves = { path: { directory: "{installDir}", files: ["profiles/*/*.level"], xml: [{ file: "players.xml", element: "player", attributes: [{ name: "saved-token", value: "" }] }] }, verified: "Source-confirmed community rollout" };
    expect(launchFixesSchema.safeParse({ saves }).success).toBe(true);
    expect(launchFixesSchema.safeParse({ saves: { ...saves, path: { ...saves.path, files: ["../private"] } } }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ saves: { ...saves, path: { ...saves.path, xml: [{ ...saves.path.xml[0], file: "*.xml" }] } } }).success).toBe(false);
  });
  it("rejects unsafe save selectors", () => {
    for (const child of ["../other", "/absolute", "C:\\other", "", "foo/../bar"]) {
      expect(launchFixesSchema.safeParse({ saves: { path: { parents: "{installDir}", child }, verified: "Fixture save location" } }).success).toBe(false);
    }
    expect(launchFixesSchema.safeParse({ saves: { path: { parents: "{installDir}", child: "saves", newestChildMatching: "[" }, verified: "Fixture save location" } }).success).toBe(false);
  });
  it("validates the actual F4 wave with strict managed RetroArch core and driver identities", () => {
    const wave = JSON.parse(readFileSync(resolve(__dirname, "../../scripts/catalog-waves/cloud-completion-F4-retroarch.requires-launcher.json"), "utf8"));
    expect(wave.operations).toHaveLength(3);
    for (const operation of wave.operations) {
      const result = launchFixesSchema.safeParse(operation.set["launcherInstall.fixes"]);
      expect(result.success, `${operation.key}: ${result.success ? "" : JSON.stringify(result.error.issues)}`).toBe(true);
    }
  });
  it("rejects malformed managed RetroArch selectors and catalog-supplied payloads", () => {
    const parse = (path: unknown) => launchFixesSchema.safeParse({ saves: { win32: { path, verified: "Synthetic; not gameplay tested" } } }).success;
    const gate = (path: unknown) => ({ requires: "effective-retroarch", path });
    expect(parse(gate({ core: "gambatte" }))).toBe(true);
    expect(parse(gate({ core: "fbneo", driverName: "bstars2" }))).toBe(true);
    expect(parse(gate({ core: "fbneo", driverName: "socbrawl" }))).toBe(true);
    for (const descriptor of [{}, { core: "unknown" }, { core: "Gambatte" }, { core: "fbneo" },
      { core: "fbneo", driver: "bstars2" }, { core: "gambatte", driverName: "bstars2" },
      { core: "gambatte", directory: "{installDir}" }, { core: "gambatte", files: ["*"] }]) {
      expect(parse(gate(descriptor)), JSON.stringify(descriptor)).toBe(false);
    }
    for (const driverName of ["", "../bstars2", "a/b", "a\\b", "a:", "a*", "BSTARS2", "a\0", "a ", "a".repeat(65), null, 123]) {
      expect(parse(gate({ core: "fbneo", driverName })), String(driverName)).toBe(false);
    }
    const selector = gate({ core: "gambatte" });
    expect(parse({ ...selector, fallback: "{installDir}" })).toBe(false);
    expect(parse({ directory: selector, files: ["**/*"] })).toBe(false);
    expect(parse(gate(selector))).toBe(false);
    expect(parse({ requires: "native-runtime", path: selector })).toBe(false);
  });
  it("validates actual G3 Luanti game and edition recipes", () => {
    const wave = JSON.parse(readFileSync(resolve(__dirname, "../../scripts/catalog-waves/cloud-completion-G3-luanti.requires-launcher.json"), "utf8"));
    expect(wave.operations.length).toBeGreaterThan(1);
    for (const operation of wave.operations) {
      const fixes = operation.set["launcherInstall.fixes"] ?? operation.set["installConfig.playbound_installer.fixes"] ?? operation.set.installConfig?.playbound_installer?.fixes;
      expect(fixes, operation.key).toBeDefined();
      const result = launchFixesSchema.safeParse(fixes);
      expect(result.success, `${operation.key}: ${result.success ? "" : JSON.stringify(result.error.issues)}`).toBe(true);
    }
  });
  it("requires exact Luanti projection capability without arbitrary payload selectors", () => {
    const descriptor = { version: 1, distribution: "luanti-5.18.1-win64-zip" };
    const directory = { requires: "luanti-worlds", path: descriptor };
    const parse = (path: unknown) => launchFixesSchema.safeParse({ saves: { win32: { path, verified: "Synthetic; not gameplay tested" } } }).success;
    expect(parse({ directory })).toBe(true);
    expect(parse({ directory, notice: "n".repeat(300) })).toBe(true);
    expect(parse({ directory, notice: "n".repeat(301) })).toBe(false);
    for (const bad of [{}, { ...descriptor, version: 2 }, { ...descriptor, version: "1" },
      { ...descriptor, distribution: "custom" }, { ...descriptor, root: "{installDir}" }]) {
      expect(parse({ directory: { ...directory, path: bad } })).toBe(false);
    }
    expect(parse({ directory: { ...directory, fallback: "{installDir}" } })).toBe(false);
    expect(parse({ directory, files: ["**/*"] })).toBe(false);
    expect(parse({ directory, xml: [] })).toBe(false);
    expect(parse({ directory, quakeCvars: [] })).toBe(false);
    expect(parse({ directory, jsonFields: [] })).toBe(false);
    expect(parse({ directory: { requires: "native-runtime", path: directory } })).toBe(false);
    expect(parse({ directory: { ...directory, path: directory } })).toBe(false);
  });
  it("requires the exact verified launch root contract and bounded literal paths", () => {
    const rule = { marker: "bins/XR_3DA.exe", config: "fsgame.ltx", sha256: "698e7904e568d372c293e0cb0c36a8350ce6e49e63ecba2263c7a873af3c2b5f",
      child: "appdata/savedgames", maxParents: 1, launchContract: "xr-engine-default" };
    const selector = { requires: "verified-launch-root", path: rule };
    const parse = (path: unknown) => launchFixesSchema.safeParse({ saves: { win32: { path, verified: "Shipped source and synthetic validation; not gameplay tested" } } }).success;
    expect(parse(selector)).toBe(true);
    expect(parse({ directory: selector, files: ["*.sav", "*.dds"] })).toBe(true);
    for (const key of Object.keys(rule)) {
      const missing: Record<string, unknown> = { ...rule }; delete missing[key];
      expect(parse({ ...selector, path: missing }), key).toBe(false);
    }
    for (const key of ["marker", "config", "child"]) {
      for (const value of ["", ".", "..", "/root", "a//b", "a/../b", "a/./b", "a/", "a\\\\b", "a\\..\\b", "a:", "a*", "a?", "a[b]", "a{b}", "a\0b", "a./b", "a /b", "a".repeat(251)]) {
        expect(parse({ ...selector, path: { ...rule, [key]: value } }), `${key}: ${value}`).toBe(false);
      }
      expect(parse({ ...selector, path: { ...rule, [key]: "nested\\file" } })).toBe(true);
    }
    for (const maxParents of [-1, 5, 1.5, "1", null]) expect(parse({ ...selector, path: { ...rule, maxParents } })).toBe(false);
    for (const sha256 of [rule.sha256.toUpperCase(), "a".repeat(63), "g".repeat(64)]) expect(parse({ ...selector, path: { ...rule, sha256 } })).toBe(false);
    expect(parse({ ...selector, path: { ...rule, launchContract: "custom" } })).toBe(false);
    expect(parse({ ...selector, fallback: "{installDir}" })).toBe(false);
    expect(parse({ ...selector, path: { ...rule, fallback: "{installDir}" } })).toBe(false);
    expect(parse({ ...selector, path: selector })).toBe(false);
    expect(parse({ requires: "native-runtime", path: selector })).toBe(false);
  });
  it("validates the account-bound Steam selector without fallback paths or identity guesses", () => {
    const selector = { steamAccount: { appId: "632360", child: "remote/UserProfiles" } };
    const parse = (path: unknown) => launchFixesSchema.safeParse({ saves: { win32: { path, verified: "Source and synthetic validation; not gameplay tested" } } }).success;
    expect(parse(selector)).toBe(true);
    expect(parse({ directory: selector, files: ["*.xml"] })).toBe(true);
    expect(parse({ steamAccount: { appId: "4294967295", child: "remote" } })).toBe(true);
    for (const appId of [0, 632360, "0", "01", "4294967296", "1e3", " 632360", "-1"]) {
      expect(parse({ steamAccount: { ...selector.steamAccount, appId } })).toBe(false);
    }
    for (const child of ["", ".", "..", "remote/../other", "remote//other", "/remote", "remote/", "remote\\other", "remote/*", "remote. ", "a".repeat(251)]) {
      expect(parse({ steamAccount: { ...selector.steamAccount, child } })).toBe(false);
    }
    expect(parse({ ...selector, path: "%APPDATA%/fallback" })).toBe(false);
    expect(parse({ steamAccount: { ...selector.steamAccount, accountId: "1" } })).toBe(false);
  });
  it("accepts profile and filtered notices without widening their 300-character bounds", () => {
    const profile = { path: "{installDir}/save", verified: "Synthetic; not gameplay tested" };
    const filtered = { directory: "{installDir}", files: ["*.sav"] };
    for (const notice of ["", "Known default root only", "n".repeat(300)]) {
      expect(launchFixesSchema.safeParse({ saves: { ...profile, notice } }).success).toBe(true);
      expect(launchFixesSchema.safeParse({ saves: { win32: { ...profile, notice, path: { ...filtered, notice } } } }).success).toBe(true);
    }
    for (const notice of ["n".repeat(301), null, 123]) {
      expect(launchFixesSchema.safeParse({ saves: { ...profile, notice } }).success).toBe(false);
      expect(launchFixesSchema.safeParse({ saves: { ...profile, path: { ...filtered, notice } } }).success).toBe(false);
    }
  });
  it("requires save verification and top-level allowlist names", () => {
    const saves = { path: "{installDir}", verified: "Verified save and restore", include: ["progress.sav"] };
    expect(launchFixesSchema.safeParse({ saves: { win32: saves, linux: false } }).success).toBe(true);
    expect(launchFixesSchema.safeParse({ saves: { ...saves, include: ["../game.exe"] } }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ saves: { path: saves.path } }).success).toBe(false);
  });
  it("validates hardware profile thresholds and requires a single settings path", () => {
    const rule = { writer: "hardware-defaults", path: "{installDir}/settings.json", params: {
      format: "json", profiles: [{ label: "Balanced", minRamMB: 8192, values: { quality: "medium" } }],
    } };
    expect(launchFixesSchema.safeParse({ configs: [rule] }).success).toBe(true);
    expect(launchFixesSchema.safeParse({ configs: [{ ...rule, path: [rule.path] }] }).success).toBe(false);
    const integrated = {...rule.params.profiles[0], integratedGpu: true};
    const accepts = (profile: typeof integrated & {dedicatedGpu?: boolean}) =>
      launchFixesSchema.safeParse({configs: [{...rule, params: {...rule.params, profiles: [profile]}}]}).success;
    expect(accepts(integrated)).toBe(true);
    expect(accepts({...integrated, dedicatedGpu:true})).toBe(false);
    rule.params.profiles[0].minRamMB = -1;
    expect(launchFixesSchema.safeParse({ configs: [rule] }).success).toBe(false);
  });
  it("validates attribute-only XML hardware defaults", () => {
    const params = { format: "xml", xmlRoot: "settings", xmlAttributes: { version: 1 }, profiles: [{ label: "Low", values: { Video: { width: 1280, fullscreen: false, caption: "<&🎮" } } }] };
    const parse = (value: unknown) => launchFixesSchema.safeParse({ configs: [{ writer: "hardware-defaults", path: "{installDir}/config.xml", params: value }] }).success;
    expect(parse(params)).toBe(true);
    for (const xmlRoot of [undefined, "xmlns", "a:b", "a><b"]) expect(parse({ ...params, xmlRoot })).toBe(false);
    for (const attrs of [null, [], "raw XML", { bad: {} }, { bad: "\u0000" }, { bad: "\ud800" }, { bad: Infinity }, { xmlns: "external" }]) {
      expect(parse({ ...params, profiles: [{ label: "Low", values: { Video: attrs } }] })).toBe(false);
    }
    for (const format of ["json", "ini"]) expect(parse({ ...params, format })).toBe(false);
  });
  it("accepts integrated GPU gates and rejects contradictory GPU requirements", () => {
    const profile = { label: "Integrated", integratedGpu: true, values: { quality: "low" } };
    const parse = (p: unknown) => launchFixesSchema.safeParse({ configs: [{ writer: "hardware-defaults", path: "{installDir}/settings.json", params: { format: "json", profiles: [p] } }] });
    expect(parse(profile).success).toBe(true);
    expect(parse({ ...profile, dedicatedGpu: true }).success).toBe(false);
    expect(parse({ ...profile, integratedGpu: "true" }).success).toBe(false);
  });
  it("accepts valid graphics recipes and rejects unsupported combinations", () => {
    expect(launchFixesSchema.safeParse({ graphics: { linux: { wrapper: "dxvk", api: "d3d11", arch: "x64" } } }).success).toBe(true);
    expect(launchFixesSchema.safeParse({ graphics: { win32: { wrapper: "dgvoodoo", api: "directdraw", arch: "x86" } } }).success).toBe(true);
    expect(launchFixesSchema.safeParse({ graphics: { wrapper: "dgvoodoo", api: "d3d11", arch: "x64" } }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ graphics: { wrapper: "dxvk", api: "directdraw", arch: "x86" } }).success).toBe(false);
  });
  it("accepts optional tweaks that only edit settings files", () => {
    const widescreen = {
      id: "widescreen",
      label: "Widescreen",
      description: "Uses your screen's shape instead of 4:3.",
      kind: "widescreen",
      whenOn: [{ writer: "ini-set", path: "{installDir}/game.ini", params: { section: "Display", set: { Widescreen: 1 } } }],
      whenOff: [{ writer: "ini-set", path: "{installDir}/game.ini", params: { section: "Display", set: { Widescreen: 0 } } }],
    };
    expect(launchFixesSchema.safeParse({ options: [widescreen] }).success).toBe(true);
    expect(launchFixesSchema.safeParse({ options: [widescreen, widescreen] }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ options: [{ ...widescreen, whenOn: [] }] }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ options: [{ ...widescreen, whenOn: [{ writer: "seed-file", params: { resource: "x" } }] }] }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ options: [{ ...widescreen, id: "wide-screen" }] }).success).toBe(false);
  });
  it("accepts one line of text for a mod list and rejects anything else", () => {
    const parse = (params: unknown) => launchFixesSchema.safeParse({ configs: [{ writer: "text-line", path: "%APPDATA%/Game/mods.txt", params }] }).success;
    expect(parse({ line: "mod my_mod.pack;", encoding: "utf16le", whilePlaying: true })).toBe(true);
    expect(parse({ line: "one\ntwo" })).toBe(false);
    expect(parse({ line: "mod my_mod.pack;", encoding: "latin1" })).toBe(false);
    expect(parse({})).toBe(false);
  });
  it("accepts platform presets and rejects unknown compatibility runtimes", () => {
    expect(launchFixesSchema.safeParse({ compatibility: { darwin: { preferredRunners: ["crossover", "wine"] } } }).success).toBe(true);
    expect(launchFixesSchema.safeParse({ compatibility: { preferredRunners: ["arbitrary-command"] } }).success).toBe(false);
  });
  it("every migrated game's fixes match the catalog schema", () => {
    for (const [slug, fixes] of Object.entries(migrated)) {
      const result = launchFixesSchema.safeParse(fixes);
      expect(result.success, `${slug}: ${result.success ? "" : JSON.stringify(result.error.issues[0])}`).toBe(true);
    }
  });
  it("every migrated save location matches the catalog schema", () => {
    const saves = JSON.parse(readFileSync(resolve(__dirname, "../../../launcher/services/saveLocations.migrated.json"), "utf8")) as Record<string, unknown>;
    for (const [slug, recipe] of Object.entries(saves)) {
      expect(launchFixesSchema.safeParse({ saves: recipe }).success, slug).toBe(true);
    }
  });

  it("the writer list matches the launcher's", () => {
    const src = readFileSync(resolve(__dirname, "../../../launcher/services/launchFixes/writers.js"), "utf8");
    const names = [...src.matchAll(/\["([a-z0-9-]+)", [A-Za-z0-9]+\]/g)].map((m) => m[1]).sort();
    expect(names).toEqual([...LAUNCH_FIX_WRITERS].sort());
  });

  it("rejects keys the catalog wave cannot store and unknown writers", () => {
    expect(launchFixesSchema.safeParse({ env: { __COMPAT_LAYER: "x" } }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ configs: [{ writer: "rm-rf" }] }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ args: [{ removeMatching: "[" }] }).success).toBe(false);
    expect(launchFixesSchema.safeParse({ preferExe: [{ names: ["game.exe"], whenLaunchMatches: "(" }] }).success).toBe(false);
  });

  it("saving a game in the admin panel keeps its fixes", () => {
    const stored = { kind: "direct-zip", url: "https://x.test/a.zip", fixes: migrated["holocure"] } as unknown as LauncherInstall;
    const payload = toPayloadLauncherInstall(stored);
    expect(payload?.fixes).toEqual(migrated["holocure"]);
    expect(launcherInstallSchema.parse(payload).fixes).toEqual(migrated["holocure"]);
    expect(launcherInstallSchema.parse({ ...payload, fixes: null }).fixes).toBeUndefined();
    expect(launcherInstallSchema.parse({ ...payload, fixes: {} }).fixes).toEqual({});
    expect(toPayloadLauncherInstall({ ...stored, fixes: {} })?.fixes).toEqual({});
  });

  it("catalog responses explicitly clear cached recipes", () => {
    for (const fixes of [undefined, null, {}]) {
      const entry = toLauncherCatalogEntry({ slug: "game", title: "Game", tagline: "", sizeMB: 1, art: { from: "#000", to: "#fff" }, launcherInstall: { enabled: true, kind: "direct-zip", fixes } });
      expect(Object.hasOwn(entry, "fixes")).toBe(true);
      expect(entry.fixes).toEqual(fixes ?? null);
    }
  });
  it("restricts verified Julius roots to pinned builds and city-save payloads", () => {
    const descriptor = { version: "1.8.0", platform: "win32", executableSha256: "a".repeat(64) };
    const directory = { requires: "julius-root", path: descriptor };
    const recipe = (path: unknown) => ({ saves: { path, verified: "Source reviewed" } });
    expect(launchFixesSchema.safeParse(recipe({ directory, files: ["*.sav"] })).success).toBe(true);
    expect(launchFixesSchema.safeParse(recipe(directory)).success).toBe(false);
    for (const files of [["*"], ["*.sav", "julius.ini"], ["../*.sav"]]) {
      expect(launchFixesSchema.safeParse(recipe({ directory, files })).success).toBe(false);
    }
    for (const patch of [{ version: "latest" }, { platform: "darwin" }, { executableSha256: "unknown" }, { arbitraryRoot: "C:/" }]) {
      expect(launchFixesSchema.safeParse(recipe({ directory: { ...directory, path: { ...descriptor, ...patch } }, files: ["*.sav"] })).success).toBe(false);
    }
    expect(launchFixesSchema.safeParse(recipe({ directory, files: ["*.sav"], xml: [] })).success).toBe(false);
  });
  it("accepts account-bound LocalLow roots and rejects ambiguous external paths", () => {
    const descriptor = { appId: "4398020", location: { root: "local-low", path: "High Mountain Games/Blastlane Racers/Users" } };
    const recipe = (value: unknown) => ({ saves: { win32: { verified: "Source reviewed", path: {
      directory: { requires: "steam-account-root", path: value }, files: ["car_progress.json"],
    } } } });
    expect(launchFixesSchema.safeParse(recipe(descriptor)).success).toBe(true);
    for (const value of [
      { ...descriptor, child: "remote" },
      { ...descriptor, appId: "4294967296" },
      ...["../other", "/root", "Users/*", "Users/Other ", "Users/Other:stream"].map(path => ({ ...descriptor, location: { root: "local-low", path } })),
      { ...descriptor, location: { root: "arbitrary", path: "Users" } },
    ]) expect(launchFixesSchema.safeParse(recipe(value)).success).toBe(false);
  });
  it("does not let native bindings broaden their reviewed payload or root", () => {
    const cases = [
      { directory: { requires: "bio-crisis-save-root" }, files: ["savedat*.dat", "sbattle.dat", "clears.dat"] },
      { directory: { requires: "syndwars-root", path: { version: "0.3.8.3283", platform: "win32", executableSha256: "a".repeat(64) } }, files: ["*.sav"] },
      { directory: { requires: "solarus-root", path: { version: 1, platform: "win32", executableSha256: "a".repeat(64), runtimeTreeSha256: "b".repeat(64), questTreeSha256: "c".repeat(64), questDatSha256: "d".repeat(64), writeDir: "zsdx" } }, files: ["save1.dat", "save2.dat", "save3.dat"] },
    ];
    const valid = (path: unknown) => launchFixesSchema.safeParse({ saves: { path, verified: "Source reviewed" } }).success;
    for (const filter of cases) {
      expect(valid(filter)).toBe(true);
      expect(valid(filter.directory)).toBe(false);
      expect(valid({ ...filter, files: ["*"] })).toBe(false);
      expect(valid({ ...filter, files: [...filter.files, "config.ini"] })).toBe(false);
      expect(valid({ ...filter, directory: { ...filter.directory, arbitraryRoot: "C:/" } })).toBe(false);
      expect(valid({ ...filter, jsonFields: [] })).toBe(false);
    }
  });
});
