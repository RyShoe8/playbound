import { expect, it } from "vitest";
import { auditHosting } from "./coverage";
it("checks public routes, sitemap, prices and measurements independently", () => {
  const report = {
    catalogStatus: "published",
    slug: "first",
    systems: { dedicatedServer: { status: "live" } },
  };
  const game = {
    key: "second:edition",
    slug: "second",
    title: "Second",
    name: "Edition",
    edition: "edition",
  };
  const result = auditHosting(
    [report, { ...report, slug: "draft", catalogStatus: "testing" }],
    { games: [game], plans: [], online: true },
    ["second", "second"],
    [
      "/hosting/basic",
      "/hosting/servers",
      "/hosting/orphan",
      "/hosting/second",
    ],
  );
  expect(result.machines).toEqual([
    {
      key: game.key,
      slug: game.slug,
      name: game.title + " · " + game.name,
      arena: [],
      ubuntu: false,
      windows: false,
    },
  ]);
  expect(result.games).toBe(2);
  expect(result.issues.map((i) => i.slug)).toEqual([
    "first",
    "orphan",
    "second",
  ]);
  expect(result.issues[0].reasons).toEqual([
    "Missing hosting page",
    "Missing sitemap entry",
  ]);
  expect(result.issues[2].reasons).toContain("Duplicate hosting page");
  expect(result.issues[2].reasons).toContain("No baseline · Edition");
  expect(result.issues[2].reasons).toContain(
    "Guide only · no priced Arena package for Edition",
  );
});
