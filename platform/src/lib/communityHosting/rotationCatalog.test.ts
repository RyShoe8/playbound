import { afterEach, expect, it } from "vitest";
import { setCatalogIntegrations } from "@/lib/integrations/overlay";
import { rotationCatalog } from "./rotationCatalog";

const game = (slug: string) => ({slug, title: slug, status: "published"});
const edition = (gameSlug: string, slug: string) => ({gameSlug, slug, status: "active", visibility: "public"});
afterEach(() => setCatalogIntegrations([]));

it("excludes pending rooms even with saved profiles, a dedicated tag and a ready parent", () => {
  const keys = ["arma-3:cold-war-rearmed-iii", "minecraft:java", "minecraft:bedrock", "grand-theft-auto-v:fivem",
    "star-wars-dark-forces-remaster:co-op-edition"];
  const games = ["arma-3", "minecraft", "grand-theft-auto-v", "dayz", "star-wars-dark-forces-remaster"].map(game);
  const editions = keys.map(key => {
    const [slug, id] = key.split(":");
    return { ...edition(slug, id), features: ["Dedicated Servers"] };
  });
  const rows = rotationCatalog(games, editions, [], keys.map(key => ({ key, gameSlug: key.split(":")[0] })), new Set([
    "arma-3", "minecraft-java", "minecraft-bedrock", "grand-theft-auto-v", "dayz", "star-wars-dark-forces-remaster"
  ]));
  for (const key of [...keys, "dayz:base", "grand-theft-auto-v:base", "minecraft:base", "star-wars-dark-forces-remaster:base"]) {
    expect(rows.has(key), key).toBe(false);
  }
});

it("includes dedicated-only and catalog integrations independently of party hosting", () => {
  setCatalogIntegrations([["new-game", {dedicatedServer:{port:2000,portEnd:2010,protocol:"udp"}}]]);
  const rows = rotationCatalog(["battlefield-1942-anthology","red-eclipse","new-game"].map(game),[],[],[],new Set(["red-eclipse","new-game"]));
  expect(rows.get("red-eclipse:base")?.ready).toBe(true);
  expect(rows.get("new-game:base")?.ready).toBe(true);
  expect(rows.get("battlefield-1942-anthology:base")?.ready).toBe(false);
});

it("checks edition-specific readiness and does not offer unsupported base games", () => {
  const rows = rotationCatalog(["rimworld","quake-ii-enhanced","team-fortress-2","openra"].map(game),
    [edition("rimworld","rimworld-together"),edition("team-fortress-2","open-fortress"),edition("openra","ra2")],
    [edition("quake-ii-enhanced","original")], [],new Set(["rimworld-together","quake-ii-original","team-fortress-2","openra"]));
  expect(rows.get("quake-ii-enhanced:original")?.ready).toBe(true);
  expect(rows.get("rimworld:rimworld-together")?.ready).toBe(true);
  expect(rows.has("rimworld:base")).toBe(false);
  expect(rows.has("quake-ii-enhanced:base")).toBe(false);
  expect(rows.get("team-fortress-2:open-fortress")?.ready).toBe(false);
  expect(rows.get("openra:ra2")?.ready).toBe(true);
});

it("honors database removals, blocked integrations and publication status", () => {
  setCatalogIntegrations([["openra",{status:{dedicatedServer:{status:"blocked",detail:"Unavailable"}}}]]);
  const original = edition("quake-ii-enhanced","original");
  const rows = rotationCatalog([game("openra"),game("quake-ii-enhanced"),{...game("terraria"),status:"testing"}],
    [{...original,suppressesSeed:true}],[original],[],new Set(["quake-ii-original","openra","terraria"]));
  expect(rows.size).toBe(0);
});

it("carries the current catalog maximum into each base game and edition", () => {
  const rows = rotationCatalog([{...game("team-fortress-2"),maxPlayers:24}],
    [edition("team-fortress-2","open-fortress")], [], [], new Set(["team-fortress-2","open-fortress"]));
  expect(rows.get("team-fortress-2:base")?.gameMaxPlayers).toBe(24);
  expect(rows.get("team-fortress-2:open-fortress")?.gameMaxPlayers).toBe(24);
});

it("hosts Reborn without offering the closed console service", () => {
  const rows = rotationCatalog([game("battlefield-1943")],
    [edition("battlefield-1943", "reborn")], [], [], new Set(["battlefield-1943-reborn"]));
  expect(rows.get("battlefield-1943:reborn")).toMatchObject({ ready: true, recipeSlug: "battlefield-1943-reborn" });
  expect(rows.has("battlefield-1943:base")).toBe(false);
});
