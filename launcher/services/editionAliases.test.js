const { test } = require("node:test");
const assert = require("node:assert/strict");
const { migrateEditionAliases, currentEditionSlug } = require("./editionAliases");
test("existing editions retain install paths and settings, migration is idempotent", () => {
  const legacy = { editionSlug: "playbound", dir: "/games/legacy", settings: { zoom: 2 } };
  const state = { holocure: { editionSlug: "playbound", editions: { playbound: legacy } } };
  assert.equal(migrateEditionAliases(state), true);
  assert.deepEqual(state.holocure.editions["multiplayer-mod"], { ...legacy, editionSlug: "multiplayer-mod" });
  assert.equal(state.holocure.editionSlug, "multiplayer-mod");
  assert.equal(migrateEditionAliases(state), false);
  assert.equal(currentEditionSlug("other", "playbound"), "playbound");
});
