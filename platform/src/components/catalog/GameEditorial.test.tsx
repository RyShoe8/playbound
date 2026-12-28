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
  for (const note of [game.thatOneThing, game.qualityBar.verdict]) {
    expect(html.split(note)).toHaveLength(2);
  }
  expect(html.split("<details")[0]).toContain("Our Verdict");
  expect(html).toContain("That One Thing");
  expect(html).not.toMatch(/Why we picked it|Great local play/);
});

it("puts the verdict after the long description", () => {
  const html = renderToStaticMarkup(<GameEditorial game={game}><p>The long read</p></GameEditorial>);
  const order = [game.thatOneThing, "The long read", "Our Verdict"].map(text => html.indexOf(text));
  expect(order[0]).toBeGreaterThan(-1);
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

it("shows standalone notes and skips missing or repeated copy", () => {
  const html = renderToStaticMarkup(<GameEditorial game={{ ...game, thatOneThing: undefined,
    whyWePickedIt: game.qualityBar.verdict }} />);
  expect(html).toContain("Our Verdict");
  expect(html).not.toMatch(/why-we-picked-it|that-one-thing/);
  expect(renderToStaticMarkup(<GameEditorial game={{ title: "Example" }} />)).toBe("");
});

it("omits the separate recommendation on editions too", () => {
  const html = renderToStaticMarkup(<GameEditorial game={game} edition={{ whyWePickedIt: "New maps." }} />);
  expect(html).not.toContain("New maps.");
  expect(html).not.toContain(game.thatOneThing);
  expect(html).not.toMatch(/Our Verdict|Great local play/);
});

it("keeps a handwritten PlayBound benefit in the game verdict only, even without a scorecard", () => {
  const verdictHighlight = "A distant friend can take the second local seat.";
  const featured = { ...game, verdictHighlight };
  const html = renderToStaticMarkup(<GameEditorial game={featured} />);
  expect(html.split("<details")[0]).toContain(verdictHighlight);
  expect(html.split(verdictHighlight)).toHaveLength(2);
  expect(renderToStaticMarkup(<GameEditorial game={featured} edition={{}} />)).not.toContain(verdictHighlight);
  const standalone = renderToStaticMarkup(<GameEditorial game={{ title: game.title, verdictHighlight }} />);
  expect(standalone).toContain("Our Verdict");
  expect(standalone).not.toContain("<details");
});
