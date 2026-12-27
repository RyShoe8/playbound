import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { pageTarget } from "../../../public/library-owned/cardRow.mjs";
import { CatalogShelf } from "./CatalogShelf";

it("gives each row a distinct pair of controls, hidden until overflow is measured", () => {
  const html = renderToStaticMarkup(<>
    <CatalogShelf label="mods"><div>First</div></CatalogShelf>
    <CatalogShelf label="editions"><div>Second</div></CatalogShelf>
  </>);
  const ids = Array.from(html.matchAll(/id="([^"]+)" role="region"/g), m => m[1]);
  expect(new Set(ids).size).toBe(2);
  expect(Array.from(html.matchAll(/aria-controls="([^"]+)"/g), m => m[1])).toEqual([ids[0], ids[0], ids[1], ids[1]]);
  expect(html.match(/class="pb-row-nav" hidden/g)).toHaveLength(2);
});

it("steps through full groups and returns from a short final page without skipping cards", () => {
  const cards = Array.from({ length: 8 }, (_, i) => ({left: i * 116, width: 100}));
  const move = (from: number, direction: 1 | -1) => pageTarget(cards, 332, from, 580, direction);
  expect(move(0, 1)).toBe(348);
  expect(move(348, 1)).toBe(580);
  expect(move(580, -1)).toBe(348);
  expect(move(348, -1)).toBe(0);
  expect(move(0, -1)).toBe(0);
  expect(move(580, 1)).toBe(580);
});

it("includes the partially visible card on narrow screens and respects manual scrolling", () => {
  const cards = [{left: 0, width: 146}, {left: 156, width: 80}, {left: 246, width: 202}, {left: 458, width: 114}];
  expect(pageTarget(cards, 180, 0, 392, 1)).toBe(156);
  expect(pageTarget(cards, 180, 180, 392, 1)).toBe(246);
  expect(pageTarget(cards, 180, 180, 392, -1)).toBe(156);
  expect(pageTarget(cards, 240, 0, 332, 1)).toBe(246);
  expect(pageTarget(cards, 600, 0, 0, 1)).toBe(0);
});
