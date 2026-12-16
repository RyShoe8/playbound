const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSaveOperationGuard } = require("./saveOperationGuard");
const { createSaveReporter } = require("./saveReporting");

test("running and starting games reject every save mutation before touching files", async () => {
  let running = true;
  const guard = createSaveOperationGuard({ isRunning: () => running });
  let called = false;
  for (const operation of ["choose-world", "snapshot", "restore", "upload", "download", "after-play"]) {
    await assert.rejects(guard.wrap(operation, () => { called = true; })(null, "game"), { code: "SAVE_GAME_RUNNING" });
  }
  running = false;
  const finish = guard.beginLaunch("game");
  assert.equal(guard.isBusy("game"), true);
  await assert.rejects(guard.wrap("download", () => { called = true; })(null, "game"), { code: "SAVE_GAME_RUNNING" });
  assert.throws(() => guard.beginLaunch("game"), { code: "SAVE_GAME_RUNNING" });
  assert.equal(called, false);
  finish();
  assert.equal(guard.isBusy("game"), false);
  assert.equal(await guard.wrap("after-play", async () => "captured")(null, "game"), "captured");
});

test("overlapping editions and launches cannot race an in-flight restore", async () => {
  const guard = createSaveOperationGuard({ isRunning: () => false });
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const restoring = guard.wrap("restore", () => held)(null, "game", "official");
  await assert.rejects(guard.wrap("upload", () => assert.fail("must not run"))(null, "game", "mod"), { code: "SAVE_OPERATION_BUSY" });
  assert.throws(() => guard.beginLaunch("game"), { code: "SAVE_OPERATION_BUSY" });
  assert.equal(await guard.wrap("list", () => "readable")(null, "game"), "readable");
  assert.equal(await guard.wrap("snapshot", () => "other game")(null, "other"), "other game");
  release("restored");
  assert.equal(await restoring, "restored");
  const finish = guard.beginLaunch("game");
  finish();
});

test("failed operations release their reservation and preserve handler arguments", async () => {
  const guard = createSaveOperationGuard({ isRunning: () => false });
  const original = new Error("disk failure");
  await assert.rejects(guard.wrap("download", async () => { throw original; })(null, "game"), error => error === original);
  const event = {};
  assert.deepEqual(await guard.wrap("restore", async (...args) => args)(event, "game", "edition", "snapshot"), [event, "game", "edition", "snapshot"]);
});

test("blocked requests report actionable categories without creating automatic bugs", async () => {
  const events = [];
  const guard = createSaveOperationGuard({ isRunning: () => true });
  const report = createSaveReporter({ report: (...args) => events.push(args) });
  await assert.rejects(report("download", guard.wrap("download", () => assert.fail("must not restore")))(null, "game", "edition"), /Close the game.*Reference:/);
  assert.equal(events[0][0], "save_operation");
  assert.equal(events[0][1].outcome, "blocked");
  assert.equal(events[0][1].errorCode, "SAVE_GAME_RUNNING");
  assert.equal(events[0][1].editionSlug, "edition");
  await assert.rejects(report("upload", async () => { throw Object.assign(new Error("private path"), { code: "SAVE_OPERATION_BUSY" }); })(null, "game"), /other save operation.*Reference:/);
  assert.equal(events[1][1].errorCode, "SAVE_OPERATION_BUSY");
  assert.doesNotMatch(JSON.stringify(events), /private path/);
});
