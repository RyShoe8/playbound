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
      ubuntuPrepared: false,
      windowsTrial: false,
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

it("separates standard packages from prepared hosts and Windows trials", () => {
  const games = ["terraria", "arma-cold-war-assault-remastered", "bombsquad"].map(slug => ({
    key: slug, slug, title: slug, name: slug, edition: "",
  }));
  const { machines, products } = auditHosting([], { games, plans: [], online: true }, [], []);
  expect(products).toEqual({ arena: 0, forge: 3, orbit: 2 });
  expect(machines[0]).toMatchObject({
    ubuntu: true, ubuntuPrepared: false, windows: true, windowsTrial: false,
  });
  expect(machines[2]).toMatchObject({ ubuntu: true, ubuntuPrepared: false, windows: true });
  expect(machines[1]).toMatchObject({
    ubuntu: false, ubuntuPrepared: true, windows: false, windowsTrial: true,
  });
});
