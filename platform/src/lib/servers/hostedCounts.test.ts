import { expect, it, vi } from "vitest";
import { getPlayerCountForGame, hasServerProvider } from "./registry";
import type { GameServer } from "./types";

vi.mock("@/lib/integrations/overlayLoader", () => ({ ensureCatalogIntegrations: async () => {} }));
vi.mock("@/lib/communityHosting/discovery", () => ({
  listJoinableCommunityServers: () => { throw new Error("must reuse snapshot"); },
}));

it("totals only the requested game's public rooms without creating a global provider", async () => {
  const rooms = [
    { gameSlug: "assaultcube", id: "a", players: 3 },
    { gameSlug: "assaultcube", id: "b", players: null },
    { gameSlug: "bzflag", id: "c", players: 9 },
  ] as GameServer[];
  expect(hasServerProvider("assaultcube")).toBe(false);
  expect(await getPlayerCountForGame("assaultcube", rooms)).toEqual({ players: 3, servers: 2 });
  expect(await getPlayerCountForGame("bzflag", [])).toEqual({ players: 0, servers: 0 });
  expect(await getPlayerCountForGame("assaultcube", [
    { ...rooms[0], editionSlug: "classic" }, rooms[1], { ...rooms[2], editionSlug: "classic" }
  ])).toEqual({ players: 3, servers: 2, editionPlayers: { classic: 3 } });
});
