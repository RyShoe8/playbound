import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CatalogHeading } from "./CatalogHeading";
import { catalogCount, matchesPerformance, performanceOptions, ratingNames, storageRating, unknownRating } from "../../public/library-owned/catalogControls.mjs";

it("puts the unique filtered total beside each title, even at zero", () => {
  const count = catalogCount([{ slug: "a" }, { slug: "b" }, { slug: "a" }]);
  expect(count).toBe(2);
  for (const [mode, title] of [["games", "Games"], ["editions", "Editions"], ["mods", "Mods"]] as const) {
    for (const value of [0, count, 1200]) {
      const html = renderToStaticMarkup(<CatalogHeading mode={mode} count={value} />);
      expect(html).toMatch(new RegExp(title + '<span role="status"[^>]*>' + value.toLocaleString("en-US") + '</span></h1>'));
    }
  }
});

it("offers every game-page result and keeps incomplete checks out of performance thresholds", () => {
  const results = [...ratingNames, storageRating, unknownRating];
  for (const name of results) {
    expect(performanceOptions.some(([value, label]) => value === name && label === name)).toBe(true);
    expect(results.filter(other => matchesPerformance(name, other))).toEqual([name]);
  }
  expect(results.filter(name => matchesPerformance("minimum", name))).toEqual(ratingNames.slice(3));
  expect(results.filter(name => matchesPerformance("recommended", name))).toEqual(ratingNames.slice(4));
});
