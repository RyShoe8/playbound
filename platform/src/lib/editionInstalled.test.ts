import { describe, expect, it } from "vitest";
import { editionInstalledFrom, requiresInstalledBase } from "./editionInstalled";

const mp = { slug: "stardew-mp", isDefault: false };
const official = { slug: "official", isDefault: true };

describe("editionInstalledFrom", () => {
  it("is false without a library row", () => {
    expect(editionInstalledFrom(null, official)).toBe(false);
  });
  it("only counts an edition the row names", () => {
    const row = { editionSlug: "official", installedEditions: ["official"] };
    expect(editionInstalledFrom(row, official)).toBe(true);
    expect(editionInstalledFrom(row, mp)).toBe(false);
    expect(editionInstalledFrom({ installedEditions: ["official", "stardew-mp"] }, mp)).toBe(true);
  });
  it("a row with no edition stands for the default edition only", () => {
    expect(editionInstalledFrom({ editionSlug: null }, official)).toBe(true);
    expect(editionInstalledFrom({ editionSlug: null }, mp)).toBe(false);
  });
  it("the launcher's default slug matches the default edition", () => {
    expect(editionInstalledFrom({ editionSlug: "default" }, official)).toBe(true);
    expect(editionInstalledFrom({ editionSlug: "default" }, mp)).toBe(false);
  });
});

it.each([
  ["star-wars-knights-of-the-old-republic", "k1-community-patch", true],
  ["openra", "combined-arms", true],
  ["minecraft", "bedrock", true],
  ["daggerfall", "daggerfall-unity", true],
  ["daggerfall", "classic-dos", false],
  ["openra", "official", false],
  ["openra", "default", false],
] as const)("checks the base prerequisite for %s / %s", (game, edition, required) => {
  expect(requiresInstalledBase({ slug: game }, { slug: edition })).toBe(required);
});
