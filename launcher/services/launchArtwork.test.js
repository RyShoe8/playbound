const { test } = require("node:test");
const assert = require("node:assert/strict");
const { launchArtwork } = require("./launchArtwork");
const url = (path) => "https://playbound.club/" + path;
const game = {
  editions: [
    { slug: "one", heroImage: "one" },
    { slug: "two", heroImage: "two", coverImage: "two" },
  ],
  baseHeroImage: "official",
  screenshots: ["wide", "unused"],
  coverImage: "poster",
};
test("artwork follows the chosen edition without pulling another edition or a gallery", () => {
  assert.deepEqual(launchArtwork(game, null, "two", url), ["two", "wide", "poster"].map(url));
  assert.deepEqual(launchArtwork(game, null, undefined, url), ["official", "wide", "poster"].map(url));
});
test("older cached and offline installs retain fallback art", () => {
  assert.deepEqual(
    launchArtwork(null, { editions: { one: { coverImage: "local" } }, coverImage: "poster" }, "one", url),
    ["local", "poster"].map(url),
  );
  assert.deepEqual(
    launchArtwork({ coverImage: "http://unsafe" }, null, null, (u) => u),
    [],
  );
});
