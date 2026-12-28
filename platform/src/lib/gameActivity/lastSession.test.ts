import { it, expect } from "vitest";
import { lastSession, reviewSession } from "./lastSession";
const games = [
  { slug: "one", title: "One" },
  { slug: "two", title: "Two" },
];
const row = { slug: "one", id: "a", at: 100, duration: 120000, event: "game_ended", party: "private" };
it("summarizes only actual play and requires evidence for the same shared launch", () => {
  expect(
    lastSession(
      games,
      [
        { ...row, event: "party_join_game" },
        { ...row, event: "edition_launched" },
        { ...row, slug: "unavailable" },
        { ...row, duration: 0 },
      ],
      [],
    ),
  ).toBeNull();
  expect(lastSession(games, [row], [{ slug: "two", party: "private" }])?.shared).toBe(false);
  expect(lastSession(games, [row], [{ slug: "one", party: "private" }])).toEqual({
    slug: "one",
    minutes: 2,
    shared: true,
    edition: null,
  });
});
it("ignores redelivery of an earlier play receipt", () => {
  expect(
    lastSession(games, [row, { ...row, id: "b", slug: "two", at: 200 }, { ...row, at: 300 }], [])?.slug,
  ).toBe("two");
});

it("reopens only a currently public matching build, without retaining the room or other players", () => {
  const game = { slug: "one", status: "published", linkedArt: { wide: "base" } } as const;
  const official = {
    gameSlug: "one",
    name: "Official",
    slug: "official",
    status: "active",
    visibility: "public",
    virtual: true,
  } as const;
  const mod = {
    ...official,
    virtual: false,
    name: "Blue",
    slug: "blue",
    linkedArt: { wide: "blue-art" },
  } as const;
  const last = lastSession(games, [{ ...row, edition: "blue", name: "Previous name" }], [])!;
  expect(reviewSession(game, last, [official, mod])).toEqual({
    editionSlug: "blue",
    name: "Blue",
    wide: "blue-art",
  });
  for (const builds of [
    [official],
    [{ ...mod, visibility: "hidden" as const }],
    [{ ...mod, gameSlug: "two" }],
    [{ ...mod, status: "archived" as const }],
  ]) {
    expect(reviewSession(game, last, builds)).toBeNull();
  }
  expect(reviewSession({ ...game, status: "testing" }, last, [mod])).toBeNull();
  expect(reviewSession(game, { ...last, editionSlug: undefined }, [official])).toBeNull();
  expect(reviewSession(game, { ...last, editionSlug: "../bad" }, [official])).toBeNull();
  expect(reviewSession(game, { slug: "one", edition: null }, [official])).toEqual({
    editionSlug: null,
    name: null,
    wide: "base",
  });
});
