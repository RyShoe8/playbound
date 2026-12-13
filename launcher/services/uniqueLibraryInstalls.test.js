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

test("GOG launcher aliases match a catalog edition by product and install directory", t => {
  const fs = require("node:fs");
  const path = require("node:path");
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "pb-gog-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "goggame-1435828767.info"), JSON.stringify({
    gameId: "1435828767", playTasks: [{ path: "Morrowind.exe" }, { path: "Morrowind Launcher.exe" }],
  }));
  const official = { dir, exe: path.join(dir, "Morrowind.exe") };
  const game = { slug: "morrowind", installedEditions: [official] };
  const alias = { slug: "custom-gog-1435828767", dir, exe: path.join(dir, "Morrowind Launcher.exe") };
  const other = { ...alias, slug: "custom-gog-999", exe: path.join(dir, "another.exe") };
  const pairs = [];
  assert.deepEqual(uniqueLibraryInstalls([alias, other, game], [], (a,b) => pairs.push([a.slug,b.slug])), [other, game]);
  assert.deepEqual(pairs, [[alias.slug, game.slug]]);
  assert.deepEqual(uniqueLibraryInstalls([alias], [{ editions: { official } }]), []);
  const sibling = { slug: "different-game", installedEditions: [official] };
  assert.equal(uniqueLibraryInstalls([alias, sibling, game]).length, 3);
});
