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

test("reviewed sources lead the matching build and keep the old URLs for offline recovery", () => {
  const linked = {
    ...game,
    linkedArt: { wide: "store-wide", poster: "store-poster" },
    editions: [{ ...game.editions[0], linkedArt: { wide: "conversion" } }, game.editions[1]],
  };
  assert.deepEqual(launchArtwork(linked, null, "one", url), ["conversion", "one", "wide", "poster"].map(url));
  assert.deepEqual(launchArtwork(linked, null, "two", url), ["two", "wide", "poster"].map(url));
  assert.deepEqual(launchArtwork(linked, null, "official", url), ["store-wide", "official", "wide", "store-poster", "poster"].map(url));
});

test("imported Steam copies prefer a wide original but keep the user's cover", () => {
  const local = { slug: "custom-steam-620", coverImage: "https://example.com/my-cover.jpg" };
  const urls = launchArtwork(null, local, null, value => value);
  assert.match(urls[0], /620\/library_hero_2x\.jpg$/);
  assert.equal(urls.at(-1), local.coverImage);
  assert.deepEqual(launchArtwork(null, local, "conversion", value => value), [local.coverImage]);
});
