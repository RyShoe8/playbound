import { it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HostingEditions } from "./HostingEditions";
vi.mock("@/lib/communityHosting/profileRecipe", () => ({
  profileRecipeSlug: ({ recipeSlug }: { recipeSlug: string }) => recipeSlug,
}));
vi.mock("@/lib/dedicatedHosting/worldBackups", () => ({
  hasWorldBackups: (slug: string) => slug === "saves",
}));
vi.mock("@/lib/serverControl/settings", () => ({
  getServerSettingProfile: (_: string, edition: string) =>
    edition === "classic" ? { maps: { rotation: true } } : undefined,
  CONTROL_FEATURE_LABELS: {},
}));
it("uses the server recipe for aliases and keeps owner imports off Orbit", () => {
  const games = [
    { slug: "morrowind", edition: "tes3mp" },
    { slug: "deus-ex-goty-edition", edition: "playbound-hx-coop" },
    { slug: "bombsquad", edition: "" },
  ].map(g => ({ ...g, key: g.slug, title: g.slug, name: g.slug, uncapped: false }));
  const html = renderToStaticMarkup(<HostingEditions profiles={games}
    planner={{ games, online: true, plans: [], software: { forge: true, orbit: true } }} />);
  const [, tes, hx, bomb] = html.split("<article");
  expect(tes).toContain("TES3MP");
  expect(hx).toContain("Import your Deus Ex files");
  expect(hx).not.toContain("Orbit");
  expect(bomb).toContain("Forge &amp; Orbit");
});
it("shows installed software only on supported base recipes", () => {
  const games = ["openarena", "luanti", "teeworlds", "flightgear", "custom"].map((slug) => ({
    slug: slug === "custom" ? "teeworlds" : slug,
    title: slug,
    name: slug,
    key: slug,
    edition: slug === "custom" ? "mod" : "",
    uncapped: false,
  }));
  const html = renderToStaticMarkup(
    <HostingEditions
      profiles={games}
      planner={{ games, online: true, plans: [] }}
    />,
  );
  const [, arena, world, tee, trial, other] = html.split("<article");
  expect(arena).toContain("27969");
  expect(world).toContain("Minetest Game");
  expect(world).toContain("Windows · One server · UDP 30000");
  expect(trial).toContain("UDP 5000");
  expect(trial).toContain("Windows · One server · UDP 5000");
  expect(tee).toContain("8303");
  expect(other).not.toContain("Private testing");
});
it("keeps features, prices, backup promises and edition links distinct", () => {
  const game = {
    slug: "fixture",
    title: "Fixture",
    name: "Classic",
    edition: "classic",
    key: "fixture:classic",
    recipe: "saves",
    uncapped: true,
  };
  const other = {
    ...game,
    key: "fixture:new",
    edition: "new",
    recipe: "other",
    name: "New",
    uncapped: false,
  };
  const games = [
    game,
    other,
    {
      ...other,
      key: "fixture:archived",
      edition: "archived",
      name: "Archived",
    },
  ];
  const html = renderToStaticMarkup(
    <HostingEditions
      profiles={games}
      planner={{
        games,
        online: true,
        plans: [
          {
            tier: "basic",
            label: "Central",
            region: "central",
            packages: [
              { slots: 4, price: 899 },
              { slots: 8, price: 1600 },
            ],
            sizes: { [game.key]: [2, 4, 8, 16], [other.key]: [8] },
          },
        ],
      }}
    />,
  );
  const [, first, second, third] = html.split("<article");
  expect(first).toContain("Back up and restore game data");
  expect(first).toContain("set a rotation");
  expect(first).toContain("30 empty minutes");
  expect(first).toContain("$8.99");
  expect(first).toContain("2–8 slots");
  expect(second).toContain("$16.00");
  expect(second).toContain("edition=new#server-planner");
  expect(second).not.toMatch(/rotation|30 empty|Back up and restore/);
  expect(third).toContain("No Arena packages");
  expect(third).not.toContain("/month");
});
