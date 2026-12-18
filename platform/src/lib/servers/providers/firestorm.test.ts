import { expect, it } from "vitest";
import { parseFirestorm } from "./firestorm";

it("counts current servers but offers only unlocked rooms with space", () => {
  const room = { prefix: "[Official]", name: "UK", map: "cq-pharaoh", players: 35, maxPlayers: 40, passworded: false, outdated: false };
  expect(parseFirestorm({servers: [null, room, {...room, passworded: true}, {...room, players: 40}, {...room, outdated: true}, {...room, players: -1}]}))
    .toEqual({players: 110, servers: 3, rooms: [{name: "[Official] UK", map: "cq-pharaoh", players: 35, capacity: 40}]});
  expect(() => parseFirestorm({})).toThrow();
});
