import { describe, expect, it } from "vitest";
import { editionDependencies, eventDependencies } from "./graph";
import { editionNeedsBase } from "../editionInstalled";
import type { Edition } from "../editionTypes";
import { editionPayloadSchema } from "../editionPayload";

describe("external edition prerequisites", () => {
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
