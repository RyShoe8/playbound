import { describe, expect, it } from "vitest";
import { canonicalModIn } from "./modCanonical";

describe("mod-only canonical identity", () => {
  const target = { slug: "correct-name", baseGameSlug: "game" };
  const alias = { slug: "old-name", baseGameSlug: "game", canonicalModSlug: "correct-name" };
  it("selects a verified target without modifying either identity", () => {
    expect(canonicalModIn(alias, new Map([[target.slug, target]]))).toBe(target);
    expect(alias.slug).toBe("old-name");
  });
  it("refuses missing, cross-game and chained/cyclic targets", () => {
    expect(canonicalModIn(alias, new Map())).toBe(alias);
    expect(canonicalModIn(alias, new Map([[target.slug, { ...target, baseGameSlug: "other" }]]))).toBe(alias);
    expect(canonicalModIn(alias, new Map([[target.slug, { ...target, canonicalModSlug: alias.slug }]]))).toBe(alias);
  });
});
