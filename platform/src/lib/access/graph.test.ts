import { describe, expect, it } from "vitest";
import { editionDependencies, eventDependencies } from "./graph";
import { editionNeedsBase } from "../editionInstalled";
import type { Edition } from "../editionTypes";
import { editionPayloadSchema } from "../editionPayload";

describe("external edition prerequisites", () => {
  it("keeps the game's access requirement for a port using original discs", () => {
    const recipe = { fixes: { javaClasspath: { jar: "port.jar", javaMajor: 25, originalMedia: true,
      targets: [{ platform: "win32", arch: "x64", digest: "a".repeat(64), mainClass: "game.Main" }] } } };
    const config = { external_installer: { url: "https://publisher.test/port" }, playbound_installer: recipe };
    const payload = { gameSlug: "original", slug: "port", name: "Port", isStandalone: false,
      installMethod: "external_installer", installConfig: config };
    const ed = editionPayloadSchema.parse(payload) as Edition;
    expect(editionNeedsBase(ed)).toBe(false);
    expect(editionDependencies("original", false, ed)).toEqual(["game:original"]);
    expect(editionNeedsBase({ ...ed, installConfig: { external_installer: config.external_installer } })).toBe(true);
    expect(editionNeedsBase({ ...ed, installConfig: { ...ed.installConfig,
      playbound_installer: { ...ed.installConfig.playbound_installer, requiresBaseDir: true } } })).toBe(true);
    for (const change of [{ jar: "../outside.jar" }, { targets: [] }, { command: "unsupported" }]) {
      expect(editionPayloadSchema.safeParse({ ...payload, installConfig: { ...config,
        playbound_installer: { fixes: { javaClasspath: { ...recipe.fixes.javaClasspath, ...change } } } } }).success).toBe(false);
    }
  });
  const input = {
    gameSlug: "homeworld-remastered-collection", slug: "rise-of-hiigara", name: "Rise of Hiigara",
    installMethod: "external_installer",
    installConfig: { external_installer: { url: "https://riseofhiigara.com/", requiredGameSlug: "freelancer" } },
  };
  it("uses the actual game for access without requiring the catalog parent to be installed", () => {
    const edition = editionPayloadSchema.parse(input) as Edition;
    expect(editionDependencies(input.gameSlug, false, edition)).toEqual(["game:freelancer"]);
    expect(editionNeedsBase(edition)).toBe(false);
    const ordinary = { ...edition, installConfig: {} };
    expect(editionDependencies(input.gameSlug, undefined, ordinary)).toEqual(["game:" + input.gameSlug]);
    expect(editionNeedsBase(ordinary)).toBe(true);
    expect(editionDependencies(input.gameSlug, true, ordinary)).toEqual([]);
    expect(editionNeedsBase({ ...edition, installMethod: "manual" })).toBe(true);
  });
  it("rejects inconsistent or malformed requirements", () => {
    expect(editionPayloadSchema.safeParse({ ...input, isStandalone: true }).success).toBe(false);
    for (const requiredGameSlug of [input.gameSlug, "../other"]) {
      const external_installer = { ...input.installConfig.external_installer, requiredGameSlug };
      expect(editionPayloadSchema.safeParse({ ...input, installConfig: { external_installer } }).success).toBe(false);
    }
  });
});

describe("event access dependencies", () => {
  it("resolves legacy OpenMOHAA event slugs to the catalog edition", () => {
    expect(eventDependencies("openmohaa", "openmohaa"))
      .toEqual(["edition:medal-of-honor-allied-assault:openmohaa"]);
  });

  it("keeps base-game events on their catalog game", () => {
    expect(eventDependencies("deus-ex", ""))
      .toEqual(["game:deus-ex-goty-edition"]);
  });
});
