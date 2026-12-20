import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import StandardsPage from "./page";
import AboutPage from "../about/page";

vi.mock("@/lib/catalog", () => ({
  listGames: async () => Array.from({ length: 257 }, (_, i) => ({
    slug: "game-" + i, qualityBar: i < 219 ? { verdict: "Recommended" } : undefined,
  })),
}));

it("counts all published games on both pages even with missing scorecards", async () => {
  const standards = renderToStaticMarkup(await StandardsPage());
  expect(standards).toContain("257 published games have cleared the bar");
  const about = renderToStaticMarkup(await AboutPage());
  expect(about).toMatch(/>257<\/div>\s*<div[^>]*>Games that cleared the bar/);
  for (const html of [standards, about]) {
    expect(html).toMatch(/<img [^>]*alt="[^"]+"/);
    expect(html).not.toContain(">219<");
  }
});
