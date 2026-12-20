import { expect, it } from "vitest";
import { hostGames } from "../dedicatedHosting/hostGames";
import { agentCapacity, agentMix } from "../dedicatedHosting/planner";
import { canJoinMachineServer } from "../multiplayer/hostModes";
import { operation } from "./registry";

for (const [recipe, spec] of Object.entries(hostGames)) {
  const [slug, edition = ""] = recipe.split(":");
  const game = { slug, edition, key: recipe };
  it(
    recipe + " can be planned and controlled on exactly the supported hosts",
    () => {
      expect(agentCapacity({ os: "ubuntu" }, game, 6)).toBe(
        "rooms" in spec ? spec.rooms : 10,
      );
      expect(agentCapacity({ os: "windows" }, game, 6)).toBe(
        "windows" in spec ? 1 : 0,
      );
      expect(agentCapacity({ os: "ubuntu", games: [] }, game, 6)).toBe(0);
      if ("max" in spec) {
        expect(agentCapacity({ os: "ubuntu" }, game, spec.max + 1)).toBe(0);
        expect(
          operation.safeParse({
            action: "configure",
            game: recipe,
            limit: spec.max + 1,
          }).success,
        ).toBe(false);
      }
      if ("rooms" in spec)
        expect(
          operation.safeParse({
            action: "start",
            game: recipe,
            room: spec.rooms + 1,
          }).success,
        ).toBe(false);
      const min = "min" in spec ? spec.min : 1;
      expect(
        operation.safeParse({
          action: "configure",
          game: recipe,
          room: 1,
          limit: min,
        }).success,
      ).toBe(!("lobby" in spec));
      expect(
        operation.safeParse({
          action: "configure",
          game: recipe,
          room: 1,
          limit: min - 1,
        }).success,
      ).toBe(false);
      for (const map of spec.maps)
        expect(
          operation.safeParse({
            action: "map",
            game: recipe,
            room: "rooms" in spec ? spec.rooms : 10,
            map,
          }).success,
        ).toBe(true);
      expect(canJoinMachineServer(slug, edition || null)).toBe(true);
    },
  );
}
it("keeps DDNet and Teeworlds in independent server ranges", () => {
  const games = [
    { key: "base", slug: "teeworlds", edition: "" },
    { key: "dd", slug: "teeworlds", edition: "ddnet" },
  ];
  const rows = games.map((g) => ({ key: g.key, count: 10, players: 4 }));
  expect(agentMix({ games }, rows, { os: "ubuntu" }, true)).toBe(1);
  expect(
    agentMix({ games }, rows, { os: "ubuntu", games: ["teeworlds"] }, true),
  ).toBe(0);
});
