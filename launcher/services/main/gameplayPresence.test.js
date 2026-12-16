"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { gameImages, presenceGame, presenceFields } = require("./gameplayPresence");
const slug = "monster-hunter-frontier";
test("Outpost sign-in does not count as gameplay or override an actual game", async () => {
  const launches = new Map([[slug, {}]]);
  assert.deepEqual(gameImages(slug), ["mhf-iel-cli.exe"]);
  assert.equal(await presenceGame(launches, () => false), null);
  assert.equal(await presenceGame(launches, () => true), slug);
  launches.set("openra", {});
  assert.equal(await presenceGame(launches, () => false), "openra");
  assert.deepEqual(presenceFields({ gameId: slug, status: "playing" }, null), { gameId: null, status: "online" });
  assert.equal(presenceFields({ gameId: slug, status: "installing" }, null).status, "installing");
});
test("stale checks cannot attach to another launch and ordinary games need no probe", async () => {
  const launches = new Map([[slug, {}]]);
  assert.equal(await presenceGame(launches, () => { launches.delete(slug); return true; }), null);
  launches.set("openra", {});
  assert.equal(await presenceGame(launches, () => assert.fail()), "openra");
  assert.deepEqual(gameImages("openra"), []);
});
