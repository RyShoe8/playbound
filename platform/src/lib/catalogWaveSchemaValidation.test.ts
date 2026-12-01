import { describe, expect, it } from "vitest";
import { parseWave, validateWaveValues } from "../../scripts/insert-catalog-wave";

const wave = (set: Record<string, unknown>, kind = "mod", key = "example") => parseWave({
  id: "schema-check-example",
  operations: [{ kind, key, expected: Object.fromEntries(Object.keys(set).map(k => [k, "previous"])), set }],
});

describe("catalog wave offline schema validation", () => {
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
  it("reports every invalid target in a wave", async () => {
    const value = wave({ license: null });
    value.operations.push(...wave({ sizeMB: "not a number" }, "mod", "another").operations);
    await expect(validateWaveValues(value)).rejects.toThrow(/mod:example[\s\S]*mod:another/);
  });
});
