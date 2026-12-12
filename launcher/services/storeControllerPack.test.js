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
test("pack is reproducible and every starter has executable outputs and valid layers", () => {
  assert.deepEqual(pack, JSON.parse(JSON.stringify(build())));
  for (const row of pack.entries.filter(row => row.strategy === "keyboard_mouse")) {
    const profile = compileStoreProfile(row, "imported", "edition");
    assert.equal(profile.status, "testing");
    assert.equal(profile.assurance, "starter");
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
