import { describe, expect, it } from "vitest";
import { serverChoiceCount, hostingChoices, featuredServers, rankedHostingGames } from "./publicLineup";

describe("hosting plan lineup", () => {
  it("ranks only selected tier games by play popularity and uses DB titles", () => {
    expect(rankedHostingGames(
      [
        { gameSlug: "openra", title: "Seed title", editions: ["combined-arms"] },
        { gameSlug: "openarena", title: "OpenArena", editions: [] },
      ],
      [{ gameSlug: "openra", title: "OpenRA", editions: [] }],
      ["some-other-game", "openarena", "openra"],
    )).toEqual([
      { gameSlug: "openarena", title: "OpenArena", editions: [] },
      { gameSlug: "openra", title: "OpenRA", editions: ["combined-arms"] },
    ]);
  });
});

it("counts a required edition once without inventing a base rental", () => {
  const only = { gameSlug: "morrowind", title: "Morrowind", hasBase: false, editions: ["tes3mp"] };
  const both = { gameSlug: "openra", title: "OpenRA", hasBase: true, editions: ["ra2"] };
  expect(hostingChoices(only)).toEqual(["TES3MP"]);
  expect(hostingChoices(both)).toEqual(["Base game", "Red Alert 2"]);
  expect(serverChoiceCount([only, both])).toBe(3);
  expect(featuredServers([only, both])).toEqual([both, only]);
});
