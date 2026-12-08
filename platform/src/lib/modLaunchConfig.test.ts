import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { modLaunchConfigSchema } from "./modLaunchConfig";
import { modPayloadSchema, emptyModDraft } from "./modPayload";
import CatalogMod from "./models/CatalogMod";

const launcher = createRequire(import.meta.url)("../../../launcher/services/modLaunchConfig.js");
const valid = { kind: "base-game", dataPath: "Scenario/Nested Data", args: ["--no-chooser", "{dataDir}"] };

describe("catalog-driven mod launches", () => {
  it("retains a verified platform runtime through validation and the database model", () => {
    const runtime = { url: "https://example.test/engine.dmg", archive: "dmg", sha256: "a".repeat(64), exeHint: "Aleph One.app" };
    const config = { ...valid, runtimeByPlatform: { darwin: runtime } };
    expect(modLaunchConfigSchema.parse(config)).toEqual(launcher.validateLaunchConfig(config));
    expect(new CatalogMod({ launchConfig: config }).toObject().launchConfig).toEqual(config);
    for (const runtimeByPlatform of [{ linux: runtime }, { unknown: runtime },
      { darwin: { ...runtime, sha256: "" } }, { darwin: { ...runtime, exeHint: "../engine.app" } },
      { darwin: { ...runtime, url: "http://example.test/engine.dmg" } }]) {
      expect(modLaunchConfigSchema.safeParse({ ...valid, runtimeByPlatform }).success).toBe(false);
      expect(() => launcher.validateLaunchConfig({ ...valid, runtimeByPlatform })).toThrow();
    }
  });
  it("admin payload retains explicit metadata and accepts its removal", () => {
    const draft = { ...emptyModDraft("base"), slug: "test-mod", title: "Test", tagline: "Test", description: "Test" };
    expect(modPayloadSchema.parse({ ...draft, launchConfig: valid }).launchConfig).toEqual(valid);
    expect(modPayloadSchema.parse({ ...draft, launchConfig: null }).launchConfig).toBeNull();
    expect(modPayloadSchema.parse(draft).launchConfig).toBeUndefined();
  });

  it("database schema retains valid configuration and rejects unsafe paths", () => {
    const doc = new CatalogMod({ launchConfig: valid });
    expect(doc.toObject().launchConfig).toEqual(valid);
    doc.launchConfig.dataPath = "../escape";
    expect(doc.validateSync()?.errors.launchConfig).toBeDefined();
  });

  it.each([".", "EMR", "Eternal 1.2.1", "Marathon Phoenix 1.4.2", "Marathon RED", "Rubicon X", "Tempus Irae Redux", "AOPID_v1.4"])("accepts explicit folder %s in platform and launcher", dataPath => {
    const config = { ...valid, dataPath };
    expect(modLaunchConfigSchema.parse(config)).toEqual(launcher.validateLaunchConfig(config));
  });

  it.each(["", "../data", "a/../../data", "/data", "C:/data", "C:data", "\\\\server\\data", "a\\b", "a//b", "a/./b", "data:stream", "data.", "data ", "data\0"])("rejects unsafe path %j at both boundaries", dataPath => {
    const value = { ...valid, dataPath };
    expect(modLaunchConfigSchema.safeParse(value).success).toBe(false);
    expect(() => launcher.validateLaunchConfig(value)).toThrow();
  });

  it.each([
    { ...valid, kind: "shell" }, { ...valid, cwd: ".." },
    { ...valid, args: [] }, { ...valid, args: ["--data={dataDir}"] },
    { ...valid, args: ["{dataDir}", ""] }, { ...valid, args: ["{dataDir}", "bad\narg"] },
  ])("rejects malformed launch instructions at both boundaries", value => {
    expect(modLaunchConfigSchema.safeParse(value).success).toBe(false);
    expect(() => launcher.validateLaunchConfig(value)).toThrow();
  });
});
