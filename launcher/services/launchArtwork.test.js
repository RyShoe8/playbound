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

test("project logo precedes generic artwork only for the linked edition",()=>{
  const meta={...game,editions:[{slug:"one",linkedArt:{logo:"logo"}}]};
  assert.deepEqual(launchArtwork(meta,null,"one",url),["logo","wide","poster"].map(url));
  assert.ok(!launchArtwork(meta,null,"official",url).includes(url("logo")));
});

test("a matching edition poster precedes a generic screenshot, even with legacy edition keys", () => {
  const meta = { ...game, editions: [null, { editionSlug: "one", linkedArt: { poster: "one-poster" } }] };
  assert.deepEqual(launchArtwork(meta, null, "one", url), ["one-poster", "wide", "poster"].map(url));
  assert.deepEqual(launchArtwork(meta, null, "two", url), ["wide", "poster"].map(url));
});

test("malformed cached artwork falls through to the installed edition without blocking launch", () => {
  const local = { editions: { one: { coverImage: "local" } } };
  const malformed = { editions: {}, screenshots: "not an array", coverImage: "broken" };
  const resolve = path => {
    if (path === "broken") throw Error("unavailable resolver");
    return url(path);
  };
  assert.deepEqual(launchArtwork(malformed, local, "one", resolve), [url("local")]);
  assert.deepEqual(launchArtwork({ coverImage: "https://bad host/" }, null, "one", u => u), []);
});
