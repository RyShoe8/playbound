import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { controlsPatch, hardwarePatch, installPathsPatch, catalogFieldUpdate, expectedFilter, isEmptyValue, parseWave, parsePendingWave, validateWaveValues } from "../../scripts/insert-catalog-wave";

it("patches only reviewed store paths and protects existing fixes on initialization", async () => {
  const child = "launcherInstall.fixes.extraExePaths";
  const paths = { linux: ["%HOME%/GOG Games/Example/start.sh"] };
  const op = { kind: "game" as const, key: "demo", expected: { [child]: null }, set: { [child]: paths } };
  const store = { enabled: true, kind: "external" };
  await validateWaveValues({ id: "test-paths", operations: [op] });
  const fixes = { saves: { win32: {} } };
  expect(installPathsPatch(op, { launcherInstall: { ...store, fixes } })).toEqual(op);
  const init = installPathsPatch(op, { launcherInstall: { ...store, fixes: null } });
  expect(init.expected).toEqual({ "launcherInstall.fixes": null });
  expect(init.set).toEqual({ "launcherInstall.fixes": { extraExePaths: paths } });
  expect(() => installPathsPatch(op, { launcherInstall: { ...store, kind: "direct-zip" } })).toThrow();
  await expect(validateWaveValues({ id: "test-paths", operations: [
    { ...op, set: { [child]: { linux: [42] } } },
  ] })).rejects.toThrow();
});

it("keeps exact array equality when Mongoose casts nested Mixed fields", async () => {
  const Game=(await import("./models/CatalogGame")).default;
  for (const schemes of [[], [{ scheme:"controller", supported:true, bindings:[] }]]) {
    const guard=expectedFilter({"controls.schemes":schemes},{controls:{schemes}});
    const query=Game.updateOne(guard,{$set:{"controls.schemes":[]}});
    expect(query.cast(Game)).toEqual({"controls.schemes":{$eq:schemes}});
  }
});

const pendingPath = resolve(process.cwd(), "scripts/catalog-wave.pending.json");
const workflowPath = resolve(process.cwd(), "../.github/workflows/apply-catalog-wave.yml");
const operation = {
  kind: "game", key: "example-game",
  expected: { releaseYear: 2001 }, set: { releaseYear: 2002 },
};

describe("one-use catalog wave", () => {
  it("guards null controls at the parent and leaves existing notes alone", () => {
    const schemes = [{ scheme: "controller", bindings: [{ action: "Evade", input: "B" }] }];
    const op = { kind: "game" as const, key: "demo", set: { "controls.schemes": schemes, title: "New" },
      expected: { "controls.schemes": [], title: "Old" } };
    const current = { controls: null, title: "Old" };
    const patch = controlsPatch(op, current);
    expect(expectedFilter(patch.expected, current)).toEqual({ controls: null, title: "Old" });
    expect(catalogFieldUpdate(patch.set)).toEqual({ $set: { controls: { schemes }, title: "New" } });
    expect(controlsPatch(op, { controls: { notes: "Keep" } })).toBe(op);
    expect(controlsPatch(op, {})).toBe(op);
    expect(() => controlsPatch({ ...op, set: { ...op.set, "controls.notes": "Extra" } }, current)).toThrow(/multiple fields/);
  });

  it("initializes only an explicitly null hardware parent with a whole-parent write guard", () => {
    const min = { os: ["windows"] };
    const op = { kind: "game" as const, key: "demo", set: { "hardwareRequirements.min": min }, expected: { "hardwareRequirements.min": null } };
    const current = { hardwareRequirements: null };
    const patch = hardwarePatch(op, current);
    expect(expectedFilter(patch.expected, current)).toEqual({ hardwareRequirements: null });
    expect(catalogFieldUpdate(patch.set)).toEqual({ $set: { hardwareRequirements: { min } } });
    expect(hardwarePatch(op, { hardwareRequirements: { recommended: min } })).toBe(op);
    expect(hardwarePatch(op, {})).toBe(op);
    const multi = { ...op, set: { ...op.set, coverImage: "new" }, expected: { ...op.expected, coverImage: "old" } };
    const combined = hardwarePatch(multi, current);
    expect(combined.expected).toEqual({ hardwareRequirements: null, coverImage: "old" });
    expect(combined.set).toEqual({ hardwareRequirements: { min }, coverImage: "new" });
    expect(multi.set).toHaveProperty(["hardwareRequirements.min"], min);
    expect(() => hardwarePatch({ ...multi, set: { ...multi.set, "hardwareRequirements.recommended": min } }, current)).toThrow(/multiple tiers/);
  });
  it("unsets only a cleared optional player counter and preserves unrelated edits", () => {
    const clear = { "integrations.playerCounter": null };
    expect(catalogFieldUpdate(clear)).toEqual({ $unset: { "integrations.playerCounter": 1 } });
    expect(catalogFieldUpdate({ ...clear, tagline: "New" })).toEqual({
      $unset: { "integrations.playerCounter": 1 }, $set: { tagline: "New" },
    });
    expect(catalogFieldUpdate({ releaseYear: null })).toEqual({ $set: { releaseYear: null } });
  });
  it("treats every stored form of empty alike, and only empty", () => {
    for (const value of [null, undefined, "", []]) expect(isEmptyValue(value)).toBe(true);
    for (const value of ["x", 0, false, ["x"]]) expect(isEmptyValue(value)).toBe(false);
    expect(expectedFilter({ a: null, b: "kept", "c.d": null }, { a: "", c: {} })).toEqual({ a: "", b: "kept", "c.d": null });
  });

  it("builds write guards Mongoose can cast for each field type", async () => {
    const Edition = (await import("./models/Edition")).default;
    const expected = { requirements: null, "requirements.min": null, "branding.heroImage": null, "branding.screenshots": null, languages: null, releaseYear: null };
    for (const current of [
      {},
      { requirements: null, branding: { heroImage: "", screenshots: [] }, languages: [], releaseYear: null },
      { requirements: { min: "" }, branding: { heroImage: null } },
    ]) {
      expect(() => Edition.find(expectedFilter(expected, current)).cast(Edition)).not.toThrow();
    }
  });

  // A push carrying a reviewed wave runs this before the wave's Action clears the file.
  it("keeps the pending file valid, with an id exactly when it has operations", async () => {
    const wave = await parsePendingWave(JSON.parse(readFileSync(pendingPath, "utf8")));
    expect(wave.id === null).toBe(wave.operations.length === 0);
  });

  it("requires one exact existing record and old values for every field", () => {
    expect(parseWave({ id: "example-wave-1", operations: [operation] }).operations).toHaveLength(1);
    expect(parseWave({ id: "example-wave-1", operations: [{
      kind: "edition", key: "example-game/expanded", expected: { verificationNote: null }, set: { verificationNote: "Verified" },
    }] }).operations).toHaveLength(1);
    expect(() => parseWave({ id: "example-wave-1", operations: [{ ...operation, expected: {} }] })).toThrow("exactly");
    expect(() => parseWave({ id: "example-wave-1", operations: [{ ...operation, set: { published: true }, expected: { published: false } }] })).toThrow("forbidden");
    expect(() => parseWave({ id: "example-wave-1", operations: [{ ...operation, set: { releaseYear: 2001 } }] })).toThrow("no change");
    expect(() => parseWave({ id: "example-wave-1", operations: [{ ...operation, key: "other/game" }] })).toThrow("must name");
  });

  it("rejects bulk, duplicate, or operator-bearing patches", () => {
    expect(() => parseWave({ id: "example-wave-1", operations: [operation, operation] })).toThrow("Duplicate");
    expect(() => parseWave({ id: "example-wave-1", operations: [{ ...operation, set: { options: { $set: 1 } }, expected: { options: null } }] })).toThrow("unsafe");
    expect(() => parseWave({ id: "example-wave-1", operations: Array.from({ length: 51 }, (_, i) => ({ ...operation, key: `game-${i}` })) })).toThrow("50");
  });

  it("clears the reviewed payload only after the apply step succeeds", () => {
    const workflow = readFileSync(workflowPath, "utf8");
    expect(workflow).toContain('"platform/scripts/catalog-wave.pending.json"');
    expect(workflow.indexOf("--apply")).toBeLessThan(workflow.indexOf("Clear the applied wave"));
    expect(workflow).toContain("git push origin HEAD:main");
    const cleanup = workflow.slice(workflow.indexOf("Clear the applied wave"));
    expect(cleanup).toContain('applied=$(git rev-parse "HEAD:$file")');
    expect(cleanup).toContain('current=$(git rev-parse "$tip:$file")');
    expect(cleanup).toMatch(/if \[ "\$current" != "\$applied" \]; then[\s\S]*?exit 0[\s\S]*?git switch --detach "\$tip"[\s\S]*?git add scripts\/catalog-wave.pending.json/);
    expect(cleanup).not.toMatch(/--apply|--force/);
  });
});


it("guards embedded documents with their stored BSON field order", () => {
  const expected = { fixes: { configs: [{ params: { fullscreen: true }, path: "settings.json", writer: "json-merge" }] } };
  const current = { fixes: { configs: [{ writer: "json-merge", path: "settings.json", params: { fullscreen: true } }] } };
  const filter = expectedFilter(expected, current);
  expect(JSON.stringify(filter.fixes)).toBe(JSON.stringify(current.fixes));
  expect(JSON.stringify(filter.fixes)).not.toBe(JSON.stringify(expected.fixes));
  expect(filter.fixes).toBe(current.fixes);
});

describe("one FAQ answer", () => {
  const wave = (expected: unknown, set: unknown, field = "faq.4.a") => ({
    id: "faq-answer-test", operations: [{ kind: "game", key: "firestorm", expected: { [field]: expected }, set: { [field]: set } }],
  });
  it("guards on the exact old answer", async () => {
    const parsed = parseWave(wave("Old.", "New."));
    await expect(validateWaveValues(parsed)).resolves.toBeUndefined();
    expect(expectedFilter({ "faq.0.a": "Old." }, { faq: [{ q: "Q", a: "Old." }] })).toEqual({ "faq.0.a": "Old." });
  });
  it("rejects missing answers and other array paths", () => {
    expect(() => parseWave(wave("", "New."))).toThrow();
    expect(() => parseWave(wave("Same.", "Same."))).toThrow();
    expect(() => parseWave(wave("Old.", "New.", "faq.4.q"))).toThrow();
    expect(() => parseWave(wave("Old.", "New.", "editions.4.a"))).toThrow();
  });
});

describe("insert-only editions of an owned game", () => {
  const wave = (recipe: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    id: "example-insert", mode: "insert-only", operations: [
      { kind: "game", key: "new-game", expected: null, insert: {
        status: "draft", title: "New Game", tagline: "A test", description: "For testing.", developerSlug: "team",
        releaseYear: 2000, sizeMB: 1, license: "Commercial", launchMethods: ["install"], website: "https://example.org/game",
        systemRequirements: { min: "Windows", recommended: "Unpublished" } } },
      { kind: "edition", key: "new-game/mod", expected: null, insert: {
        name: "Mod", shortDescription: "A mod", description: "A mod.", isStandalone: false, platforms: ["Windows"], links: {},
        firstPlaySteps: [], version: "1", license: "Free", verificationNote: "",
        installConfig: { playbound_installer: { requiresBaseDir: true, overlayUrl: "https://example.org/mod.exe", ...recipe } }, ...extra } },
    ],
  });

  it("runs a mod's setup program only for a pinned file", async () => {
    const pin = "0123456789abcdef0123456789abcdef";
    await expect(parsePendingWave(wave({ kind: "locate-then-nsis" }))).rejects.toThrow(/base requirement/);
    await expect(parsePendingWave(wave({ kind: "locate-then-nsis", checksumMd5: pin }))).resolves.toBeTruthy();
    await expect(parsePendingWave(wave({ kind: "locate-then-zip", extraOverlays: [{ url: "http://example.org/p.zip" }] }))).rejects.toThrow();
  });

  it("carries the page text but never visibility", async () => {
    await expect(parsePendingWave(wave({ kind: "locate-then-zip" }, { longDescription: "About.", bestFor: ["a"] }))).resolves.toBeTruthy();
    await expect(parsePendingWave(wave({ kind: "locate-then-zip" }, { visibility: "public" }))).rejects.toThrow();
  });
});
