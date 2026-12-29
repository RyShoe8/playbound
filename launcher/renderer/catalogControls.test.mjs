import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { editionShortcuts, ownedBaseSlugs, isCatalogTag, catalogCount, formatCount, performanceOptions, matchesPerformance } from "../../platform/public/library-owned/catalogControls.mjs";

const source = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("the launcher packages the website's catalog controls and uses the same ratings endpoint", () => {
  assert.match(source("../scripts/sync-shared-ui.js"), /"catalogControls\.mjs"/);
  assert.match(source("./catalogControls.js"), /library-owned\/catalogControls\.mjs/);
  assert.match(source("../main.js"), /\/api\/hardware\/catalog\?/);
  assert.match(source("../../platform/src/components/DiscoverFilters.tsx"), /\/api\/hardware\/catalog\?/);
});

test("old offline catalogs keep descriptive tags without duplicate feature and price filters", () => {
  const cached = ["Mods", "  free to play", "Free To Play", "Free-to-play", "Classic", "Mod Support",
    "Community Content", " COMMUNITY-content ", "Community Expansion"];
  assert.deepEqual(cached.filter(isCatalogTag), ["Classic", "Community Expansion"]);
});

test("two builds of the same game count separately and duplicate rows count once", () => {
  const rows = ["a/editions/one", "a/editions/two", "a/editions/one"].map(slug => ({ slug }));
  assert.equal(catalogCount(rows), 2);
  assert.equal(formatCount(catalogCount([])), "0");
  assert.equal(formatCount(1234), "1,234");
});

test("performance options match the shared game-page results", () => {
  const realResults = performanceOptions.filter(([value, label]) => value === label);
  assert.equal(realResults.length, 9);
  for (const [value, label] of realResults) assert.equal(matchesPerformance(value, label), true);
  assert.equal(matchesPerformance("minimum", "Make Some Room"), false);
  assert.equal(matchesPerformance("recommended", "Smooth Sailing"), true);
});

test("edition shortcuts use confirmed base installs and combine device and account evidence", () => {
  assert.deepEqual(editionShortcuts.map(([id]) => id), ["owned", "multiplayer", "active", "controller"]);
  const owned = ownedBaseSlugs([
    {gameSlug:"saved", saved:true}, {gameSlug:"standalone", owned:true}, {gameSlug:"linked", baseOwned:true},
  ], [
    {slug:"pending", exe:"setup.exe", pending:true},
    {slug:"missing", editionSlug:"official"},
    {slug:"edition", exe:"edition.exe", installedEditions:[{editionSlug:"other", exe:"other.exe"}]},
    {slug:"local", exe:"game.exe"},
    {slug:"both", editionSlug:"other", installedEditions:[{editionSlug:"official", exe:"base.exe"}]},
  ]);
  assert.deepEqual([...owned], ["linked", "local", "both"]);
});
