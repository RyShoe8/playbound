import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./views/library.js", import.meta.url), "utf8");
const start = source.indexOf("export function libraryGenres(");
const end = source.indexOf("function syncGenreOptions(");
const context = {};
vm.runInNewContext(`${source.slice(start, end).replaceAll("export function", "function")}; this.api = { libraryGenres, filterLibraryRows, librarySearchKey };`, context);
const { libraryGenres, filterLibraryRows, librarySearchKey } = context.api;

const rows = [
  { title: "Zeta", slug: "zeta", genres: ["Shooter", "Action"] },
  { title: "Alpha", slug: "custom-steam-1", genres: ["Strategy"] },
  { title: "Mid", slug: "mid", genres: [] },
];

test("genre picker filters to one genre instead of grouping", () => {
  assert.deepEqual([...libraryGenres(rows)], ["Action", "Shooter", "Strategy"]);
  assert.deepEqual(filterLibraryRows(rows, { genre: "Action" }).map(row => row.title), ["Zeta"]);
});

test("library always reads A-Z and combines search, source and genre", () => {
  assert.deepEqual(filterLibraryRows(rows).map(row => row.title), ["Alpha", "Mid", "Zeta"]);
  assert.deepEqual(filterLibraryRows(rows, { source: "custom-steam-" }).map(row => row.title), ["Alpha"]);
  assert.deepEqual(filterLibraryRows(rows, { source: "catalog", query: "z" }).map(row => row.title), ["Zeta"]);
});

test("toolbar has no sort control", () => {
  assert.ok(!source.includes(`id="library-order"`) && !source.includes("Sort library"));
  assert.ok(source.includes('id="library-genre"'));
});

test("jump-to-game search ignores case, spaces and punctuation", () => {
  const games = [{ title: "Half-Life", slug: "half-life" }, { title: "Halo", slug: "halo" }, { title: "Pokémon", slug: "x" }];
  assert.equal(librarySearchKey("Half-Life: Source"), "halflifesource");
  assert.deepEqual(filterLibraryRows(games, { query: "half life" }).map(row => row.title), ["Half-Life"]);
  assert.deepEqual(filterLibraryRows(games, { query: "  HAL " }).map(row => row.title), ["Half-Life", "Halo"]);
  assert.deepEqual(filterLibraryRows(games, { query: "pokemon" }).map(row => row.title), ["Pokémon"]);
  assert.deepEqual(filterLibraryRows(games, { query: "" }).length, 3);
});

test("library uses global search and a dedicated multiplayer filter",()=>{
  assert.ok(!source.includes('id="library-search"'));
  assert.ok(source.includes('#global-search-input'));
  assert.ok(source.includes('value="party"'));
});
