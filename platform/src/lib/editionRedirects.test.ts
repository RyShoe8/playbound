import { describe, expect, it } from "vitest";
import { currentEditionSlug, editionPagePath, isBaseGameEditionRow, retiredEditionRedirect } from "./editionRedirects";
import { withPageQuery } from "./pagePaths";
import { editionPayloadSchema } from "./editionPayload";

describe("retired edition redirects", () => {
  it("sends the old Daggerfall PlayBound edition to Daggerfall Unity", () => {
    expect(retiredEditionRedirect("daggerfall", "playbound-remastered")).toBe("/games/daggerfall/editions/daggerfall-unity");
  });

  it("sends the removed Quake Champions pack to the game page", () => {
    expect(retiredEditionRedirect("quake-champions", "qc-champions-pack")).toBe("/games/quake-champions");
  });

  it("leaves every other edition alone", () => {
    expect(retiredEditionRedirect("daggerfall", "daggerfall-unity")).toBeNull();
  });
});

describe("edition install links", () => {
  const base = { gameSlug: "alien-swarm", slug: "reactive-drop", name: "Reactive Drop" };

  it("accepts storefront protocol links, which are not http(s)", () => {
    const parsed = editionPayloadSchema.safeParse({
      ...base,
      installMethod: "external_installer",
      installConfig: { external_installer: { url: "steam://install/563560" } },
    });
    expect(parsed.success).toBe(true);
  });

  it("still rejects a link with no scheme", () => {
    const parsed = editionPayloadSchema.safeParse({
      ...base,
      installMethod: "external_installer",
      installConfig: { external_installer: { url: "reactivedrop.com" } },
    });
    expect(parsed.success).toBe(false);
  });
});

describe("renamed edition slugs", () => {
  it("resolves the old slug only for its own game", () => {
    expect(currentEditionSlug("team-fortress-2", "tf2-classic")).toBe("tf2-classified");
    expect(currentEditionSlug("team-fortress-2", "official")).toBe("official");
    expect(currentEditionSlug("other-game", "tf2-classic")).toBe("tf2-classic");
  });
});

describe("base game rows", () => {
  it("recognises a row standing for the base game, by slug or by type", () => {
    expect(isBaseGameEditionRow({ slug: "official", type: "community" })).toBe(true);
    expect(isBaseGameEditionRow({ slug: "steam-build", type: "official" })).toBe(true);
    expect(isBaseGameEditionRow({ slug: "ddnet", type: "community" })).toBe(false);
    for (const slug of ["java", "bedrock"]) {
      expect(isBaseGameEditionRow({ gameSlug: "minecraft", slug, type: "official" })).toBe(false);
    }
    expect(isBaseGameEditionRow({ gameSlug: "minecraft", slug: "official", type: "official" })).toBe(true);
  });
  it("sends retired duplicates to their game page", () => {
    expect(retiredEditionRedirect("trigger-rally", "trigger-rally-portable")).toBe("/games/trigger-rally");
    expect(retiredEditionRedirect("quake-champions", "qc-steam")).toBe("/games/quake-champions");
  });
});

describe("canonical edition destinations", () => {
  it("links a synthetic official edition directly to its parent game", () => {
    expect(editionPagePath("openra", { slug: "official", virtual: true })).toBe("/games/openra");
  });

  it.each(["ra2", "combined-arms", "crystallized-nexus", "tiberian-dawn-hd", "official", "epic", "browser"])("preserves a stored %s edition", (slug) => {
    expect(editionPagePath("openra", { slug, virtual: false })).toBe(`/games/openra/editions/${slug}`);
  });

  it("links to a renamed edition without an extra redirect", () => {
    expect(editionPagePath("team-fortress-2", { slug: "tf2-classic", virtual: false })).toBe("/games/team-fortress-2/editions/tf2-classified");
  });

  it("keeps install tabs, filters, repeated values and escaping through consolidation", () => {
    expect(withPageQuery("/games/openra", { tab: "install", q: "a & b", filter: ["one", "two"], sort: undefined }))
      .toBe("/games/openra?tab=install&q=a+%26+b&filter=one&filter=two");
    expect(withPageQuery("/games/openra")).toBe("/games/openra");
  });
});
