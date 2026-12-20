import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { GameEditorial } from "./GameEditorial";

const game = {
  title: "Example",
  thatOneThing: "A changing map.",
  whyWePickedIt: "Great local play.",
  qualityBar: {
    genuinelyFree: true, finished: true, activelyMaintained: true,
    standsAlone: true, highQuality: true, lastVerified: "2025-03-01",
    verdict: "Worth returning to.",
  },
};

it("publishes each editorial note once before the optional assessment or in its own section", () => {
  const html = renderToStaticMarkup(<GameEditorial game={game} />);
  for (const note of [game.thatOneThing, game.qualityBar.verdict, game.whyWePickedIt]) {
    expect(html.split(note)).toHaveLength(2);
  }
  expect(html.split("<details")[0]).toContain("Our Verdict");
  expect(html).toContain("That One Thing");
});

it("shows standalone notes and skips missing or repeated copy", () => {
  const html = renderToStaticMarkup(<GameEditorial game={{ ...game, thatOneThing: undefined,
    whyWePickedIt: game.qualityBar.verdict }} />);
  expect(html).toContain("Our Verdict");
  expect(html).not.toMatch(/why-we-picked-it|that-one-thing/);
  expect(renderToStaticMarkup(<GameEditorial game={{ title: "Example" }} />)).toBe("");
});

it("uses the edition recommendation without attributing the base review to it", () => {
  const html = renderToStaticMarkup(<GameEditorial game={game} edition={{ whyWePickedIt: "New maps." }} />);
  expect(html).toContain("New maps.");
  expect(html).toContain(game.thatOneThing);
  expect(html).not.toMatch(/Our Verdict|Great local play/);
});
