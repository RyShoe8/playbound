const test = require("node:test");
const assert = require("node:assert/strict");
const { uniqueLibraryInstalls } = require("./uniqueLibraryInstalls");

test("catalog wins over imported aliases regardless of discovery order", () => {
  const catalog = { slug: "fixture", title: "Fixture", dir: "/games/fixture", exe: "/games/fixture/client.exe" };
  const alias = { ...catalog, slug: "custom-folder-copy" };
  const differentBinary = { ...alias, exe: "/games/fixture/start.exe" };
  const anotherCopy = { ...alias, dir: "/second", exe: "/second/start.exe" };
  assert.deepEqual(uniqueLibraryInstalls([alias, differentBinary, anotherCopy, catalog]), [anotherCopy, catalog]);
  assert.deepEqual(uniqueLibraryInstalls([alias], [catalog]), []);
});

test("keeps catalog editions, shared runtimes and argument-specific games separate", () => {
  const same = { exe:"/games/common/dosbox.exe" };
  const games = [{...same, slug:"cat"}, {...same, slug:"other"}, {...same, slug:"custom-third"}];
  assert.deepEqual(uniqueLibraryInstalls(games), games);
  const modes = ["A","B"].map(mode => ({slug:"custom-" + mode, exe:"/game/client", launchArgs:[mode]}));
  assert.deepEqual(uniqueLibraryInstalls(modes), modes);
});
