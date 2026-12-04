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
  it("accepts migrated save recipes and rejects unsafe selectors", () => {
    const saveRecipes = JSON.parse(readFileSync(resolve(__dirname, "../../../launcher/services/saveLocations.migrated.json"), "utf8")) as Record<string, unknown>;
    for (const [slug, saves] of Object.entries(saveRecipes)) expect(launchFixesSchema.safeParse({ saves }).success, slug).toBe(true);
    for (const child of ["../other", "/absolute", "C:\\other", "", "foo/../bar"]) {
      expect(launchFixesSchema.safeParse({ saves: { path: { parents: "{installDir}", child }, verified: "Fixture save location" } }).success).toBe(false);
    }
    expect(launchFixesSchema.safeParse({ saves: { path: { parents: "{installDir}", child: "saves", newestChildMatching: "[" }, verified: "Fixture save location" } }).success).toBe(false);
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
    rule.params.profiles[0].minRamMB = -1;
    expect(launchFixesSchema.safeParse({ configs: [rule] }).success).toBe(false);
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
});
