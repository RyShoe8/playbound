"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const wave = require("../../platform/scripts/catalog-waves/cloud-completion-editions-H.json");
const research = require("../../platform/scripts/catalog-waves/cloud-completion-editions-H.research.json");
const { createSaveData } = require("./SaveData");
const { mergeFixes } = require("./launchFixes/catalogFixes");
const locations = require("./saveLocations");
const FIELD = "installConfig.playbound_installer.fixes";
const requested = ["brawlhalla/brawlhalla-steam", "brawlhalla/brawlhalla-competitive",
  "dune-legacy/playbound-edition", "dune-legacy/dunecity", "everquest/project-quarm", "everquest/project-99",
  "freedoom/gzdoom", "freedoom/ashes-2063-standalone", "freedoom/zandronum", "freedoom/dsda-doom",
  "freedoom/ashes-2063", "freedoom/pirate-doom", "ground-control-anthology/playbound-connect",
  "heroes-of-might-and-magic-3-complete/wog", "holocure/playbound"];

test("all requested editions have sourced outcomes and exact public save-only guards", () => {
  assert.deepEqual(research.outcomes.map(x => x.key).sort(), requested.sort());
  for (const outcome of research.outcomes) {
    assert.ok(["recipe", "safe-inherit", "provider-managed", "blocked-safe"].includes(outcome.status));
    assert.ok(outcome.sources.length);
    for (const source of outcome.sources) assert.match(research.sources[source].url, /^https:\/\//);
  }
  for (const op of wave.operations) {
    const [game, edition] = op.key.split("/");
    const row = research.publicSnapshots.find(x => x.slug === game).editions.editions.find(x => x.slug === edition);
    assert.equal(row.virtual, false);
    assert.deepEqual(Object.keys(op.expected), [FIELD]);
    assert.deepEqual(Object.keys(op.set), [FIELD]);
    assert.deepEqual(op.expected[FIELD], row.installConfig.playbound_installer?.fixes ?? null);
    const other = structuredClone(op.set[FIELD]); delete other.saves;
    const prior = structuredClone(op.expected[FIELD] || {}); delete prior.saves;
    assert.deepEqual(other, prior, "preserve all non-save fixes and installer sibling fields");
  }
});

test("unbound total conversions stop inherited base recipes and stay disabled offline", () => {
  for (const op of wave.operations.filter(x => x.set[FIELD].saves === false)) {
    const base = research.publicSnapshots.find(x => x.slug === op.key.split("/")[0]).install.fixes;
    const fixes = mergeFixes(base, op.set[FIELD]);
    assert.equal(fixes.saves, false);
    assert.equal(locations.saveDirFor(op.key.split("/")[0], { fixes, platform: "win32" }), null);
    assert.equal(locations.supportsCloudSaves(op.key.split("/")[0], { fixes, platform: "win32" }), false);
  }
});

for (const op of wave.operations.filter(x => x.set[FIELD].saves !== false)) {
  test(`${op.key}: filtered progress restores while controls and credentials stay local`, async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-edition-h-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const live = path.join(root, "live"); await fs.mkdir(live);
    const filter = op.set[FIELD].saves.win32.path;
    const files = [...new Set(filter.files.map(pattern => pattern.replaceAll("**/", "").replaceAll("*", "slot")))];
    for (const file of files) {
      await fs.mkdir(path.dirname(path.join(live, file)), { recursive: true });
      await fs.writeFile(path.join(live, file), "original progress");
    }
    const excluded = ["settings.json", "controls.cfg", "account.token", "network-adapter.ini", "debug.log", "unrelated-game/slot.sav"];
    for (const file of excluded) {
      await fs.mkdir(path.dirname(path.join(live, file)), { recursive: true });
      await fs.writeFile(path.join(live, file), "local-only");
    }
    const sd = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
    const [game, edition] = op.key.split("/");
    const snap = await sd.snapshot(game, edition, live, { filter });
    assert.equal(snap.status, "captured"); assert.equal(snap.files, files.length);
    for (const file of excluded) await assert.rejects(fs.access(path.join(snap.dir, file)), { code: "ENOENT" });
    for (const file of files) await fs.writeFile(path.join(live, file), "new progress");
    for (const file of excluded) await fs.writeFile(path.join(live, file), "new local-only");
    const restored = await sd.restore(game, edition, live, snap.id, { filter });
    for (const file of files) assert.equal(await fs.readFile(path.join(live, file), "utf8"), "original progress");
    for (const file of excluded) assert.equal(await fs.readFile(path.join(live, file), "utf8"), "new local-only");
    assert.ok(restored.safetySnapshot);
    assert.deepEqual(await sd.list(game, "other-edition"), []);
    for (const [platform, rule] of Object.entries(op.set[FIELD].saves)) {
      if (rule === false) continue;
      assert.match(rule.verified, /not gameplay tested/);
      if (platform !== "win32") assert.equal(rule.path.directory.requires, "native-runtime");
    }
  });
}

test("native additions refuse Windows executables on Unix and edition removal clears override", () => {
  const dune = wave.operations.find(x => x.key === "dune-legacy/playbound-edition").set[FIELD];
  assert.equal(locations.saveDirFor("dune-legacy", { fixes: dune, platform: "linux", executable: "/games/dunelegacy.exe" }), null);
  assert.deepEqual(mergeFixes({}, null), {});
  const holo = wave.operations.find(x => x.key === "holocure/playbound").set[FIELD];
  const base = research.publicSnapshots.find(x => x.slug === "holocure").install.fixes;
  assert.deepEqual(mergeFixes(base, holo).configs, base.configs, "save recipe does not replace existing settings writer");
});

test("edition roots resolve from their own engine and configured OS folders before first save", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-edition-roots-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ctx = { platform: "win32", home: path.join(root, "home"), appData: path.join(root, "roaming"),
    localAppData: path.join(root, "local"), documents: path.join(root, "documents"), savedGames: path.join(root, "saved"),
    installDir: root, exeDir: root, executable: path.join(root, "game.exe") };
  await fs.writeFile(path.join(root, "zandronum.exe"), "marker");
  await fs.writeFile(path.join(root, "dsda-doom.exe"), "marker");
  const expected = {
    "dune-legacy/playbound-edition": path.join(ctx.appData, "dunelegacy"),
    "dune-legacy/dunecity": path.join(ctx.appData, "dunecity"),
    "freedoom/gzdoom": path.join(ctx.savedGames, "GZDoom"),
    "freedoom/zandronum": root,
    "freedoom/dsda-doom": path.join(root, "dsda_doom_data"),
    "holocure/playbound": path.join(ctx.localAppData, "HoloCure"),
  };
  for (const op of wave.operations.filter(x => x.set[FIELD].saves !== false)) {
    assert.equal(locations.saveDirFor(op.key.split("/")[0], { ...ctx, fixes: op.set[FIELD] }), expected[op.key], op.key);
  }
  const classic = wave.operations.find(x => x.key === "dune-legacy/playbound-edition").set[FIELD];
  const custom = path.join(root, "custom-config");
  assert.equal(locations.saveDirFor("dune-legacy", { ...ctx, platform: "linux", executable: path.join(root, "dunelegacy"),
    xdgConfigHome: custom, fixes: classic }), path.join(custom, "dunelegacy"));
  assert.equal(locations.saveDirFor("dune-legacy", { ...ctx, platform: "darwin", executable: path.join(root, "dunelegacy"),
    fixes: classic }), path.join(ctx.home, "Library", "Application Support", "Dune Legacy"));
  const gz = wave.operations.find(x => x.key === "freedoom/gzdoom").set[FIELD];
  assert.equal(locations.saveDirFor("freedoom", { ...ctx, platform: "darwin", executable: path.join(root, "gzdoom"),
    fixes: gz }), path.join(ctx.documents, "GZDoom", "Savegames"));
});
