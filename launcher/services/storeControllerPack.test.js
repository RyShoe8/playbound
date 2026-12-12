"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const pack = require("./inputEngine/store-controller-pack.json");
const { build } = require("../scripts/build-store-controller-pack.cjs");
const { storeControlProfile } = require("./storeControlProfiles");
const { storeControllerRecipe } = require("./storeControllerPack");
const { compileStoreProfile } = require("./inputEngine/storeProfileTemplates");
const { createInputEngine } = require("./inputEngine");
const { VK } = require("./inputEngine/vkCodes");
const { BUTTON, emptyPadState } = require("./couch/protocol");
const { profileGuide } = require("./inputEngine/profileGuide");
test("ranked coverage contains 100 playable selections for each of three stores", () => {
  const { playable } = require("../scripts/refresh-controller-coverage.cjs");
  const coverage = require("./inputEngine/store-controller-coverage.json");
  for (const store of ["steam", "epic", "ea"]) {
    const rows = pack.entries.filter(row => row.targetSet === `popular-${store}-100`);
    assert.equal(rows.length, 100, store);
    assert.ok(rows.every(row => row.strategy !== "excluded"));
    assert.equal(new Set(rows.map(row => JSON.stringify(row.selector))).size, 100);
  }
  assert.ok(coverage.entries.every(playable));
  assert.equal(coverage.excludedEntries.length, 6);
  const ea = require("./inputEngine/ea-popular-controller-targets.json");
  assert.match(ea.methodology, /proxy/);
  assert.ok(ea.entries.every((row, index) => row.rank === index + 1 && (index === 0 || row.playerCount <= ea.entries[index - 1].playerCount)));
});
test("documented RPG and strategy profiles retain their distinct commands", () => {
  const output = (id, action) => storeControlProfile({ store: "steam", storeId: id }, "fixture").actions.find(row => row.id === action).output.vk;
  assert.equal(output("1238040", "space"), "Space");
  assert.equal(output("1238040", "left"), "Q");
  assert.equal(output("24980", "use"), "X");
  assert.equal(output("24980", "melee"), "LeftShift");
  assert.equal(output("17480", "confirm"), "Q");
  assert.equal(output("24800", "inventory"), "H");
  assert.equal(storeControlProfile({ store: "steam", storeId: "17300" }, "fixture"), null);
});

test("DayZ preview uses current on-foot actions instead of legacy vault and stance keys", () => {
  const profile = storeControlProfile({ store: "steam", storeId: "221100" }, "fixture");
  const output = id => profile.actions.find(row => row.id === id).output;
  assert.equal(profile.assurance, "documented");
  assert.equal(output("jump").vk, "Space");
  assert.equal(output("crouch").vk, "C");
  assert.equal(output("map").vk, "LeftAlt");
  assert.equal(output("slot4").vk, "Q");
  assert.equal(output("slot2").vk, "E");
  assert.deepEqual(output("slot1"), { type: "mouseWheel", delta: 120 });
  assert.ok(!profile.actions.some(row => ["V", "Z"].includes(row.output.vk)));
  assert.equal(profile.antiCheatCompatibility, "unknown");
  assert.deepEqual(profile.testedControllers, []);
});
test("guide exposes emitted keys, notes and shortcut layers without mutating the profile", () => {
  const profile = storeControlProfile({ store: "steam", storeId: "24980" }, "fixture");
  const snapshot = JSON.stringify(profile);
  const guide = profileGuide(profile);
  assert.equal(guide.bindings.find(binding => binding.input === "Y").output, "X");
  assert.equal(guide.contexts[0].trigger, "LB");
  assert.equal(guide.contexts[0].bindings.find(binding => binding.input === "A").output, "1");
  assert.match(guide.notes, /manual/);
  assert.equal(JSON.stringify(profile), snapshot);
});
test("pack is reproducible and every starter has executable outputs and valid layers", () => {
  assert.deepEqual(pack, JSON.parse(JSON.stringify(build())));
  for (const row of pack.entries.filter(row => row.strategy === "keyboard_mouse")) {
    const profile = compileStoreProfile(row, "imported", "edition");
    assert.equal(profile.status, "testing");
    assert.equal(profile.assurance, row.assurance);
    if (row.assurance === "documented") assert.ok(row.sources.length > 0);
    assert.deepEqual(profile.testedControllers, []);
    for (const action of profile.actions) {
      if (action.output.type === "key") assert.ok(VK[action.output.vk], `${row.title}: ${action.output.vk}`);
      else assert.ok(["mouseButton", "mouseWheel"].includes(action.output.type));
    }
    for (const bindings of [profile.bindings, ...profile.contexts.map(c => c.bindings)]) {
      assert.equal(new Set(bindings.map(b => b.physicalInput)).size, bindings.length);
      for (const binding of bindings) assert.ok(profile.actions.some(a => a.id === binding.actionId));
    }
  }
});
test("Epic selection requires namespace and item identity; native never installs a mapper", () => {
  for (const row of pack.entries.filter(row => row.selector.store === "epic")) {
    const record = { store: "epic", storeNamespace: row.selector.namespace, storeItemId: row.selector.itemIds[0] };
    assert.equal(storeControllerRecipe(record), row);
    assert.equal(storeControllerRecipe({ ...record, storeNamespace: "wrong" }), null);
    assert.equal(storeControllerRecipe({ store: "epic", title: row.title }), null);
    if (row.strategy !== "keyboard_mouse") assert.equal(storeControlProfile(record, "custom-epic"), null);
    else assert.equal(storeControlProfile(record, "custom-epic", "selected").editionSlug, "selected");
  }
});
test("two buttons sharing a key keep it held until both release", () => {
  const engine = createInputEngine({ actions: ["a", "b"].map(id => ({ id, output: { type: "key", vk: "Space" } })),
    bindings: [{ actionId: "a", physicalInput: "A" }, { actionId: "b", physicalInput: "B" }], stickMouseSettings: { enabled: false } });
  const tick = buttons => engine.tick({ ...emptyPadState(0), buttons }, 1 / 60);
  assert.deepEqual(tick(BUTTON.A), [{ cmd: "key", vk: VK.Space, action: "down" }]);
  assert.deepEqual(tick(BUTTON.A | BUTTON.B), []);
  assert.deepEqual(tick(BUTTON.B), []);
  assert.deepEqual(tick(0), [{ cmd: "key", vk: VK.Space, action: "up" }]);
});
test("wheel fires once per press and never during release or cleanup", () => {
  const engine = createInputEngine({ actions: [{ id: "wheel", output: { type: "mouseWheel", delta: -120 } }],
    bindings: [{ actionId: "wheel", physicalInput: "A" }], stickMouseSettings: { enabled: false } });
  const tick = buttons => engine.tick({ ...emptyPadState(0), buttons }, 1 / 60);
  assert.deepEqual(tick(BUTTON.A), [{ cmd: "mouseWheel", delta: -120 }]);
  assert.deepEqual(tick(BUTTON.A), []);
  assert.deepEqual(tick(0), []);
  assert.deepEqual(engine.releaseAll(), []);
});

test("pointer layouts avoid arbitrary keyboard shortcuts and retain shared mouse holds", () => {
  const profile = storeControlProfile({ store: "ea", title: "Plants vs. Zombies GOTY Edition" }, "fixture");
  assert.equal(profile.assurance, "documented");
  assert.deepEqual(profile.contexts, []);
  assert.ok(profile.actions.every(action => action.output.type !== "key"));
  const engine = createInputEngine(profile);
  const tick = (buttons, rt) => engine.tick({ ...emptyPadState(0), buttons, rt }, 1 / 60);
  assert.deepEqual(tick(BUTTON.A, 0), [{ cmd: "mouseButton", button: "left", action: "down" }]);
  assert.deepEqual(tick(BUTTON.A, 1), []);
  assert.deepEqual(tick(0, 1), []);
  assert.deepEqual(tick(0, 0), [{ cmd: "mouseButton", button: "left", action: "up" }]);
});

test("documented layouts can omit unsupported keys and shortcut layers", () => {
  const profile = compileStoreProfile({ title: "Fixture", template: "cursor", keys: { inventory: null, middle: null }, shortcuts: [] }, "fixture");
  assert.ok(!profile.actions.some(action => ["inventory", "middle"].includes(action.id)));
  assert.ok(!profile.bindings.some(binding => ["BACK", "RS"].includes(binding.physicalInput)));
  assert.deepEqual(profile.contexts, []);
  assert.throws(() => compileStoreProfile({ title: "Fixture", template: "cursor", keys: { typo: null } }, "fixture"), /Unknown controller action/);
});
