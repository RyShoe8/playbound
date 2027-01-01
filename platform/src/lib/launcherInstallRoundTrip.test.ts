import { describe, expect, it } from "vitest";
import { gamePayloadSchema, INSTALLER_NOTE_LIMIT, launcherInstallSchema, toPayloadLauncherInstall } from "@/lib/gamePayload";
import { firstZodErrorMessage } from "@/lib/zodError";

/**
 * The recipe the admin API hands back must be a recipe the admin API accepts.
 *
 * Mongo returns an unset path as null, so a read-modify-write — fetch a game,
 * change one URL, PATCH it back — arrived carrying `needsDotNetMajor: null` and
 * was rejected with "expected number, received null". Every string field
 * already tolerated null; the four flags and the one number did not, so callers
 * had to strip nulls before a save would go through.
 *
 * The fixture below is a real document as the API returned it (7KAA), nulls in
 * exactly the places Mongo puts them.
 */

const AS_READ = {
  enabled: true,
  kind: "direct-installer",
  repo: null,
  assetPattern: null,
  exeHint: null,
  url: "https://sourceforge.net/projects/skfans/files/7KAA%202.15.7/7kaa-install-2.15.7-win32.exe/download",
  urlMac: null,
  urlMacX64: null,
  urlLinux: null,
  assetPatternMac: null,
  assetPatternLinux: null,
  fileName: "7kaa-install-2.15.7-win32.exe",
  uploadId: null,
  versionLabel: "2.15.7",
  steamAppId: null,
  steamPrerequisites: [],
  knownExePaths: [],
  registryTitles: [],
  installRoot: null,
  connectArgs: [],
  note: "Auto-discovered installer download",
  detectedVersion: null,
  lastVersionCheckAt: null,
  versionCheckStatus: null,
  versionCheckNote: null,
  autoUpdatePinned: true,
  overlayUrl: null,
  overlayFileName: null,
  overlayDest: null,
  unwrapSingleRoot: false,
  needsDosBox: false,
  needsAdmin: false,
  needsDotNetMajor: null,
};

describe("launcherInstallSchema accepts what the API returns", () => {
  it.each([599, INSTALLER_NOTE_LIMIT])("preserves a %i-character note on both game and recipe saves", (length) => {
    const note = "First run downloads the game.\n".padEnd(length, "x");
    const recipe = launcherInstallSchema.parse({ ...AS_READ, note });
    const edit = gamePayloadSchema.pick({ launcherInstall: true }).parse({
      launcherInstall: toPayloadLauncherInstall(recipe as never),
    });
    expect(edit.launcherInstall?.note).toBe(note);
    expect(launcherInstallSchema.parse(edit.launcherInstall).note).toBe(note);
  });

  it("identifies the installer note and its limit instead of returning an invalid union", () => {
    const result = gamePayloadSchema.pick({ launcherInstall: true }).safeParse({
      launcherInstall: { ...AS_READ, note: "x".repeat(INSTALLER_NOTE_LIMIT + 1) },
    });
    if (result.success) throw new Error("Accepted an oversized note");
    expect(firstZodErrorMessage(result.error)).toMatch(/^launcherInstall\.note: .*2,000 characters/);
  });

  it("keeps empty notes nullable and the short-field limit intact", () => {
    for (const note of [" ", null, undefined]) {
      expect(launcherInstallSchema.parse({ ...AS_READ, note }).note).toBeNull();
    }
    expect(launcherInstallSchema.safeParse({ ...AS_READ, exeHint: "x".repeat(501) }).success).toBe(false);
  });

  it("keeps launch arguments and add-ons through an admin save", () => {
    const fields = {
      launchArgs: ["-mod", "Pack-1.0,Extra-2.0"],
      addons: [{ id: "pack", name: "Pack", url: "https://example.org/pack.7z", fileName: "pack.7z",
        sha256: "a".repeat(64), required: true, extract: true, reuse: true, dest: "Pack-1.0" }],
    };
    const payload = toPayloadLauncherInstall(launcherInstallSchema.parse({ ...AS_READ, ...fields }) as never);
    expect(payload).toMatchObject(fields);
    expect(launcherInstallSchema.parse(payload)).toMatchObject(fields);
    // Absent stays absent, so seed values still fill in.
    expect(toPayloadLauncherInstall(launcherInstallSchema.parse({ ...AS_READ, launchArgs: [], addons: null }) as never))
      .toMatchObject({ launchArgs: undefined, addons: undefined });
  });
  it("preserves native ARM64 downloads through a catalog edit round trip", () => {
    const fields = { fileNameMac: "client.dmg", fileNameLinux: "client.tar.gz", urlWinArm64: "https://example.org/win-arm64.zip", urlLinuxArm64: "https://example.org/linux-arm64.tar.gz" };
    const parsed = launcherInstallSchema.parse({ ...AS_READ, ...fields });
    const payload = toPayloadLauncherInstall(parsed as never);
    expect(payload).toMatchObject(fields);
    expect(launcherInstallSchema.parse(payload)).toMatchObject(fields);
  });
  it("parses a document straight back without stripping nulls first", () => {
    const parsed = launcherInstallSchema.safeParse(AS_READ);
    expect(parsed.success ? null : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`))
      .toBeNull();
  });

  it("null on any nullable flag or number is accepted, not type-rejected", () => {
    // Each of these produced its own 400 before.
    for (const key of [
      "needsDotNetMajor",
      "unwrapSingleRoot",
      "needsDosBox",
      "needsAdmin",
      "autoUpdatePinned",
    ] as const) {
      const parsed = launcherInstallSchema.safeParse({ ...AS_READ, [key]: null });
      expect(parsed.success, `${key}: null was rejected`).toBe(true);
    }
  });

  it("a null flag normalises to absent, the way toPayloadLauncherInstall emits it", () => {
    const parsed = launcherInstallSchema.parse({ ...AS_READ, needsDosBox: null });
    expect(parsed.needsDosBox).toBeUndefined();
    expect(parsed.needsDotNetMajor).toBeUndefined();
  });

  it("null autoUpdatePinned means pinned, matching toPayloadLauncherInstall", () => {
    expect(launcherInstallSchema.parse({ ...AS_READ, autoUpdatePinned: null }).autoUpdatePinned).toBe(true);
    expect(launcherInstallSchema.parse({ ...AS_READ, autoUpdatePinned: false }).autoUpdatePinned).toBe(false);
    expect(launcherInstallSchema.parse({ ...AS_READ, autoUpdatePinned: true }).autoUpdatePinned).toBe(true);
  });

  it("real values still survive, and are still validated", () => {
    const parsed = launcherInstallSchema.parse({
      ...AS_READ,
      needsDotNetMajor: 8,
      needsAdmin: true,
      unwrapSingleRoot: true,
    });
    expect(parsed.needsDotNetMajor).toBe(8);
    expect(parsed.needsAdmin).toBe(true);
    expect(parsed.unwrapSingleRoot).toBe(true);

    // Being liberal about null must not mean accepting nonsense.
    expect(launcherInstallSchema.safeParse({ ...AS_READ, needsDotNetMajor: 0 }).success).toBe(false);
    expect(launcherInstallSchema.safeParse({ ...AS_READ, needsDotNetMajor: -1 }).success).toBe(false);
    expect(launcherInstallSchema.safeParse({ ...AS_READ, needsDotNetMajor: 1.5 }).success).toBe(false);
    expect(launcherInstallSchema.safeParse({ ...AS_READ, needsAdmin: "yes" }).success).toBe(false);
  });

  it("parsing is a fixed point: parse -> payload -> parse", () => {
    /*
     * The property that was actually broken. Whatever the API returns, feeding
     * it back in must produce the same recipe rather than an error.
     */
    const once = launcherInstallSchema.parse(AS_READ);
    const payload = toPayloadLauncherInstall(once as never);
    const twice = launcherInstallSchema.parse(payload as never);
    expect(twice).toEqual(once);
  });

  it("retains the default archive checksum on edit and accepts an explicit removal", () => {
    const checksumMd5 = "b".repeat(32);
    const recipe = launcherInstallSchema.parse({ ...AS_READ, checksumMd5 });
    expect(launcherInstallSchema.parse(toPayloadLauncherInstall(recipe as never)).checksumMd5).toBe(checksumMd5);
    expect(launcherInstallSchema.parse({ ...recipe, checksumMd5: null }).checksumMd5).toBeNull();
    expect(launcherInstallSchema.safeParse({ ...recipe, checksumMd5: "wrong" }).success).toBe(false);
  });

  it("the per-platform URLs added for mac and Linux round-trip too", () => {
    const withPlatforms = {
      ...AS_READ,
      urlLinux:
        "https://sourceforge.net/projects/skfans/files/7KAA%202.15.7/7kaa-2.15.7-linux-x86-64.tar.gz/download",
      urlMac: "https://example.com/game.dmg",
      urlMacX64: null,
    };
    const parsed = launcherInstallSchema.parse(withPlatforms);
    expect(parsed.urlLinux).toContain("linux-x86-64.tar.gz");
    expect(parsed.urlMac).toBe("https://example.com/game.dmg");
    expect(parsed.urlMacX64).toBeNull();
  });
});
