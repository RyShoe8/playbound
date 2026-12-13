import { describe, expect, it } from "vitest";
import { ownedStoreActions, ownedStoreCover, ownedStoreSlug, uniqueOwnedStoreGames } from "./ownedStoreGames";

describe("owned store games in the library grid", () => {
  it("gives store games slugs the Sources filter matches", () => {
    expect(ownedStoreSlug({ store: "Steam", id: "620", title: "Portal 2" })).toBe("custom-steam-620");
    expect(ownedStoreSlug({ store: "GOG.com", id: "1207658924", title: "Witcher" }).startsWith("custom-gog-")).toBe(true);
    expect(ownedStoreSlug({ store: "Epic Games Store", id: "Fortnite", title: "Fortnite" })).toBe("custom-epic-Fortnite");
    expect(ownedStoreSlug({ store: "Microsoft Store", id: "9NBLGGH4R315", title: "Halo" }).startsWith("custom-xbox-")).toBe(true);
  });

  it("merges imports, keeps covers and Playnite ids, and reads A–Z", () => {
    const playniteId = "11111111-2222-3333-4444-555555555555";
    const games = uniqueOwnedStoreGames([
      { games: [{ store: "Steam", id: "620", title: "Portal 2" }, { store: "GOG", id: "1", title: "Alpha" }] },
      { games: [{ store: "steam", id: "620", title: "Portal 2", playniteId }] },
    ]);
    expect(games.map(game => game.title)).toEqual(["Alpha", "Portal 2"]);
    expect(games[1].playniteId).toBe(playniteId);
    expect(ownedStoreCover(games[1])).toBe("/api/library/artwork/custom-steam-620");
    expect(ownedStoreActions(games[1]).map(([label]) => label)).toEqual(["Install via Steam", "Open in Playnite"]);
  });
});
