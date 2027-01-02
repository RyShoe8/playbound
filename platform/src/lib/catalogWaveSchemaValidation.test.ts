import { describe, expect, it } from "vitest";
import { parseWave, validateWaveValues } from "../../scripts/insert-catalog-wave";

const wave = (set: Record<string, unknown>, kind = "mod", key = "example") => parseWave({
  id: "schema-check-example",
  operations: [{ kind, key, expected: Object.fromEntries(Object.keys(set).map(k => [k, "previous"])), set }],
});

describe("catalog wave offline schema validation", () => {
  it("replaces only a reviewed hosting note, never adding or removing the restriction", async () => {
    const key = "integrations.dedicatedServerPending";
    const note = wave({ [key]: "External joins pending" }, "game");
    await expect(validateWaveValues(note)).resolves.toBeUndefined();
    for (const value of [null, "", " ", "x".repeat(501), true]) {
      await expect(validateWaveValues(wave({ [key]: value }, "game"))).rejects.toThrow();
    }
    note.operations[0].expected[key] = null;
    await expect(validateWaveValues(note)).rejects.toThrow();
    await expect(validateWaveValues(wave({ [key]: "Pending" }, "edition", "example/mod"))).rejects.toThrow();
    await expect(validateWaveValues(wave({ "integrations.dedicatedServer": {} }, "game"))).rejects.toThrow();
  });
  it("guards replacement of existing game lobby directions without changing launch arguments", async () => {
    const field = "integrations.multiplayer.client.inGameSteps";
    const change = wave({[field]: ["Pick the server", "Join the crew"]}, "game");
    await expect(validateWaveValues(change)).rejects.toThrow();
    change.operations[0].expected[field] = ["Start the game", "Choose a lobby"];
    await expect(validateWaveValues(change)).resolves.toBeUndefined();
    change.operations[0].set[field] = ["New instructions", ""];
    await expect(validateWaveValues(change)).rejects.toThrow();
    await expect(validateWaveValues(wave({"integrations.multiplayer.client.launchArguments":["-custom"]}, "game"))).rejects.toThrow();
  });
  it("accepts a narrow player-counter patch and explicit removal", async () => {
    await expect(validateWaveValues(wave({ "integrations.playerCounter": {
      provider: "steam-concurrent", appId: 630, label: "Alien Swarm",
    } }, "game"))).resolves.toBeUndefined();
    await expect(validateWaveValues(wave({ "integrations.playerCounter": null }, "game"))).resolves.toBeUndefined();
  });
  it("accepts what a game shipped with, and only the known values", async () => {
    await expect(validateWaveValues(wave({ "integrations.originalMultiplayer": "lan" }, "game"))).resolves.toBeUndefined();
    await expect(validateWaveValues(wave({ "integrations.originalMultiplayer": "local" }, "game"))).resolves.toBeUndefined();
    await expect(validateWaveValues(wave({ "integrations.originalMultiplayer": "internet" }, "game"))).rejects.toThrow();
    await expect(validateWaveValues(wave({ "integrations.originalMultiplayer": "lan" }, "edition", "game/edition"))).rejects.toThrow("Unknown schema field");
  });
  it("rejects invalid counter providers, IDs, and unrelated Mixed children", async () => {
    for (const counter of [{ provider: "invented", appId: 630 }, { provider: "steam-concurrent", appId: -1 }]) {
      await expect(validateWaveValues(wave({ "integrations.playerCounter": counter }, "game"))).rejects.toThrow();
    }
    await expect(validateWaveValues(wave({ "integrations.unreviewed": true }, "game"))).rejects.toThrow("Unknown schema field");
  });
  it("rejects clearing a required license before an apply can start", async () => {
    await expect(validateWaveValues(wave({ license: null }))).rejects.toThrow("license");
  });
  it("does not demand untouched required fields or connect to Mongo", async () => {
    await expect(validateWaveValues(wave({ description: "Reviewed description" }))).resolves.toBeUndefined();
  });
  it("rejects unknown fields instead of silently dropping a correction", async () => {
    await expect(validateWaveValues(wave({ descriptino: "Typo" }))).rejects.toThrow("Unknown schema field");
  });
  it("checks nested array validators", async () => {
    await expect(validateWaveValues(wave({ installSteps: [{ platform: "unsupported", text: "Install" }] }))).rejects.toThrow("platform");
  });
  it("accepts nullable optional fields and valid nested content", async () => {
    await expect(validateWaveValues(wave({ developerName: null, installSteps: [{ platform: "all", text: "Use the author’s package", command: null }] }))).resolves.toBeUndefined();
  });
  it("validates dotted edition fields without replacing the parent document", async () => {
    await expect(validateWaveValues(wave({ "branding.heroImage": "https://example.com/hero.png" }, "edition", "example/community"))).resolves.toBeUndefined();
  });
  it("checks edition choices on narrow updates without changing sibling fixes", async () => {
    const field = "installConfig.playbound_installer.fixes.editionChoice";
    const spec = { base: "official", platforms: ["windows"], label: "Modern", detail: "Larger menus" };
    const validate = (value: unknown) => validateWaveValues(wave({ [field]: value }, "edition", "example/modern"));
    await expect(validate(spec)).resolves.toBeUndefined();
    await expect(validate({ ...spec, platforms: ["unknown"] })).rejects.toThrow();
    await expect(validate({ ...spec, command: "run" })).rejects.toThrow();
    await expect(validate(null)).resolves.toBeUndefined();
  });
  it("reports every invalid target in a wave", async () => {
    const value = wave({ license: null });
    value.operations.push(...wave({ sizeMB: "not a number" }, "mod", "another").operations);
    await expect(validateWaveValues(value)).rejects.toThrow(/mod:example[\s\S]*mod:another/);
  });
  it("rejects malformed save operations inside Mongoose Mixed fixes fields", async () => {
    const fixes = { saves: { path: { requires: "unknown-save-engine", path: "{exeDir}" }, verified: "Source reviewed" } };
    for (const [kind, key, set] of [
      ["game", "example", { "launcherInstall.fixes": fixes }],
      ["edition", "example/community", { "installConfig.playbound_installer.fixes": fixes }],
      ["edition", "example/community", { installConfig: { playbound_installer: { fixes } } }],
    ] as const) {
      await expect(validateWaveValues(wave(set, kind, key))).rejects.toThrow("Catalog wave schema validation failed");
    }
  });
  it("allows valid save-only fixes and explicit recipe removal", async () => {
    await expect(validateWaveValues(wave({ "launcherInstall.fixes": {
      saves: { path: "{exeDir}/saves", verified: "Source and synthetic restore checked" },
    } }, "game"))).resolves.toBeUndefined();
    await expect(validateWaveValues(wave({ "launcherInstall.fixes": null }, "game"))).resolves.toBeUndefined();
  });
});
