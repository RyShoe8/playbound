import { it, expect } from "vitest";
import { lastSession } from "./lastSession";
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
