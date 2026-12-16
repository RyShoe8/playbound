import { describe, expect, it } from "vitest";
import { hostableProfileStubs, readyGameHostSlugs, readyPublishedHostableCatalog } from "./hostableProfiles";

describe("hostable profile stubs", () => {
  it("offers only the Original Quake II client for its classic dedicated server", () => {
    const gameSlug = "quake-ii-enhanced";
    const editions = [
      { gameSlug, slug: "original", features: ["Dedicated Servers"] },
      { gameSlug, slug: "quake-ii-rtx", features: ["Dedicated Servers"] },
    ];
    expect(hostableProfileStubs([], editions, [gameSlug])).toEqual([
      { key: `${gameSlug}:original`, gameSlug, editionSlug: "original", recipeSlug: "quake-ii-original" },
    ]);
    const ready = readyPublishedHostableCatalog([{ slug: gameSlug, title: "Quake II Enhanced", status: "published" }], editions, [], new Set(["quake-ii-original"]));
    expect(ready.editions.map(row => row.slug)).toEqual(["original"]);
  });
  it("offers the Platinum base game and the openMERC edition of Soldier of Fortune", () => {
    const gameSlug = "soldier-of-fortune-platinum-edition";
    const editions = [{ gameSlug, slug: "openmerc", features: ["Dedicated Servers"] }, { gameSlug, slug: "official", features: ["Dedicated Servers"] }];
    expect(hostableProfileStubs([], editions, [gameSlug]).map((row) => row.key)).toEqual([`${gameSlug}:base`, `${gameSlug}:openmerc`]);
    const ready = readyPublishedHostableCatalog([{ slug: gameSlug, title: "Soldier of Fortune", status: "published" }], editions, [], new Set([gameSlug]));
    expect(ready.editions.map((row) => row.slug)).toEqual(["openmerc"]);
  });
  it("offers HX co-op rather than vanilla Deus Ex or single-player mods", () => {
    const hx = { gameSlug: "deus-ex-goty-edition", slug: "playbound-hx-coop", features: ["Multiplayer"] };
    const gmdx = { gameSlug: "deus-ex-goty-edition", slug: "gmdx", features: ["Dedicated Servers"] };
    expect(hostableProfileStubs([], [hx, gmdx], [hx.gameSlug])).toEqual([
      { key: "deus-ex-goty-edition:playbound-hx-coop", gameSlug: hx.gameSlug, editionSlug: hx.slug, recipeSlug: hx.gameSlug },
    ]);
    expect(readyPublishedHostableCatalog([{ slug: hx.gameSlug, title: "Deus Ex", status: "published" }], [hx, gmdx], [], new Set([hx.gameSlug])).editions).toEqual([hx]);
  });

  it("keeps Open Fortress under the TF2 edition with its own recipe", () => {
    const edition = { gameSlug: "team-fortress-2", slug: "open-fortress", features: ["Dedicated Servers"] };
    const rows = hostableProfileStubs([], [edition]);
    expect(rows.find(row => row.key === "team-fortress-2:open-fortress")?.recipeSlug).toBe("open-fortress");
    expect(rows.some(row => row.gameSlug === "open-fortress")).toBe(false);
  });
  it("maps Together to its recipe without offering vanilla RimWorld hosting", () => {
    const edition = { gameSlug: "rimworld", slug: "rimworld-together", features: ["Multiplayer"] };
    expect(hostableProfileStubs([], [edition], ["rimworld"])).toEqual([{ key: "rimworld:rimworld-together", gameSlug: "rimworld", editionSlug: "rimworld-together", recipeSlug: "rimworld-together" }]);
    expect(readyPublishedHostableCatalog([{slug:"rimworld",title:"RimWorld",status:"published"}],[edition],[],new Set(["rimworld-together"])).editions).toEqual([edition]);
  });
  it("offers every hostable game's base profile when nothing is stored", () => {
    const keys = hostableProfileStubs([], []).map((s) => s.key);
    for (const key of ["openttd:base", "luanti:base", "freeciv:base", "ysoccer:base", "battle-for-wesnoth:base", "re-volt-rvgl:base"]) {
      expect(keys).toContain(key);
    }
  });

  it("does not repeat a stored profile or its edition", () => {
    const stubs = hostableProfileStubs(
      [{ key: "openra:base", gameSlug: "openra", editionSlug: null }, { key: "openra:combined-arms", gameSlug: "openra", editionSlug: "combined-arms" }],
      [{ gameSlug: "openra", slug: "combined-arms" }, { gameSlug: "openra", slug: "tiberian-dawn-hd" }]
    );
    const keys = stubs.map((s) => s.key);
    expect(keys).not.toContain("openra:base");
    expect(keys).not.toContain("openra:combined-arms");
    expect(keys).toContain("openra:tiberian-dawn-hd");
  });

  it("never lists an alias slug, and ignores editions of games that are not hostable", () => {
    const stubs = hostableProfileStubs([], [{ gameSlug: "not-a-hostable-game", slug: "x" }]);
    expect(stubs.some((s) => s.gameSlug === "0-ad" || s.gameSlug === "tes3mp")).toBe(false);
    expect(stubs.some((s) => s.gameSlug === "not-a-hostable-game")).toBe(false);
  });

  it("limits admin fallback profiles to games present in the database catalog", () => {
    const stubs = hostableProfileStubs([], [{ gameSlug: "openra", slug: "combined-arms" }], ["openarena"]);
    expect(stubs.map((profile) => profile.key)).toEqual(["openarena:base"]);
  });

  it("offers a database-tagged dedicated game before a code recipe is registered", () => {
    const stubs = hostableProfileStubs([], [], ["new-dedicated-game"]);
    expect(stubs.map((profile) => profile.key)).toEqual(["new-dedicated-game:base"]);
  });
});

describe("ready published hosting catalog", () => {
  it("uses every ready VPS recipe even before the website's static recipe list catches up", () => {
    const ready = readyGameHostSlugs({
      "new-vps-game": { ready: true },
      "old-alias": { ready: true },
      "missing-files": { ready: false },
    }, { "old-alias": "new-vps-game" });
    const games = [
      { slug: "new-vps-game", title: "New VPS Game", status: "published", published: true },
      { slug: "missing-files", title: "Missing Files", status: "published", published: true },
    ];
    expect([...ready]).toEqual(["new-vps-game"]);
    expect(readyPublishedHostableCatalog(games, [], [], ready).games.map((game) => game.slug)).toEqual(["new-vps-game"]);
  });

  it("uses the catalog status when the legacy published flag is stale", () => {
    const games = [
      { slug: "factorio", title: "Factorio", status: "published", published: false },
      { slug: "legacy-game", title: "Legacy Game", published: true },
      { slug: "draft-game", title: "Draft Game", status: "draft", published: true },
    ];
    expect(readyPublishedHostableCatalog(games, [], [], new Set(games.map((game) => game.slug)))
      .games.map((game) => game.slug)).toEqual(["factorio", "legacy-game"]);
  });

  it("keeps unready and unpublished games in VPS testing but out of enrollment", () => {
    const games = [
      { slug: "openra", title: "OpenRA", status: "published", published: true },
      { slug: "factorio", title: "Factorio", status: "testing", published: false },
      { slug: "terraria", title: "Terraria", status: "published", published: true },
    ];
    const editions = [
      { gameSlug: "openra", slug: "combined-arms", features: ["Dedicated Servers"] },
      { gameSlug: "openra", slug: "official", isDefault: true, features: ["Dedicated Servers"] },
      { gameSlug: "openra", slug: "singleplayer-mod", features: ["Singleplayer"] },
      { gameSlug: "factorio", slug: "modded", features: ["Dedicated Servers"] },
    ];
    const result = readyPublishedHostableCatalog(games, editions, [], new Set(["openra", "factorio"]));
    expect(result.games.map((game) => game.slug)).toEqual(["openra"]);
    expect(result.editions.map((edition) => edition.slug)).toEqual(["combined-arms"]);
  });

  it("does not enroll Open Fortress solely because TF2's different server is ready", () => {
    const games = [{ slug: "team-fortress-2", title: "Team Fortress 2", status: "published" }];
    const editions = [{ gameSlug: "team-fortress-2", slug: "open-fortress", features: ["Dedicated Servers"] }];
    const stored = [{ key: "team-fortress-2:open-fortress", gameSlug: "team-fortress-2", editionSlug: "open-fortress" }];
    expect(readyPublishedHostableCatalog(games, editions, stored, new Set(["team-fortress-2"])).editions).toEqual([]);
    expect(readyPublishedHostableCatalog(games, editions, stored, new Set(["team-fortress-2", "open-fortress"])).editions).toEqual(editions);
  });
  it("enrolls only OpenRA editions with a supported dedicated recipe", () => {
    const games = [{ slug: "openra", title: "OpenRA", status: "published" }];
    const editions = [
      { gameSlug: "openra", slug: "combined-arms", features: ["Multiplayer"] },
      { gameSlug: "openra", slug: "ra2", features: ["Multiplayer"] },
      { gameSlug: "openra", slug: "singleplayer-mod", features: ["Singleplayer"] },
    ];
    expect(readyPublishedHostableCatalog(games, editions, [], new Set(["openra"]))
      .editions.map((edition) => edition.slug)).toEqual(["combined-arms", "ra2"]);
  });
});

it("never offers a generic Minecraft server or leaks a Testing edition into paid hosting", () => {
  const game = { slug:"minecraft", title:"Minecraft", status:"published" };
  const editions = ["java","bedrock","other"].map(slug => ({gameSlug:game.slug, slug, isDefault:slug==="java"}));
  for (const slug of ["java","bedrock"]) {
    const ready = new Set(["minecraft-" + slug]);
    expect(readyPublishedHostableCatalog([{...game,status:"testing"}], editions, [], ready).games).toEqual([]);
    const eligible = readyPublishedHostableCatalog([game], editions, [], ready);
    expect(hostableProfileStubs([], eligible.editions, eligible.games.map(g=>g.slug))).toEqual([
      { key:"minecraft:"+slug, gameSlug:"minecraft", editionSlug:slug, recipeSlug:"minecraft-"+slug }
    ]);
  }
});
