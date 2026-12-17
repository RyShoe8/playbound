const test = require("node:test");
const assert = require("node:assert/strict");
const { controllerSupportFor } = require("./gameControllerConfig");
const { resolveControlsForGame } = require("./gameControls");
const { storeControlProfile } = require("./storeControlProfiles");

for (const slug of ["7-days-to-die", "palworld", "valheim", "satisfactory", "ark-survival-evolved",
  "ark-survival-ascended", "factorio", "project-zomboid", "enshrouded", "grand-theft-auto-v-legacy", "rust"]) {
  test(slug + " resolves a controller path and both control guides without a store scan", () => {
    assert.equal(controllerSupportFor(slug).kind, "native");
    const { schemes } = resolveControlsForGame(slug);
    for (const input of ["keyboard", "controller"]) assert.ok(schemes.some(s => s.scheme === input && s.supported && s.bindings.length));
  });
}

test("Java cannot inherit a Bedrock controller guide from the catalog", () => {
  const controls = resolveControlsForGame("minecraft", null, "bedrock");
  assert.ok(controls.schemes.some(s => s.scheme === "controller"));
  assert.equal(controllerSupportFor("minecraft", "bedrock").kind, "native");
  assert.equal(controllerSupportFor("minecraft", "java").kind, "unsupported");
  assert.deepEqual(resolveControlsForGame("minecraft", { controls }, "java").schemes.map(s => s.scheme), ["keyboard"]);
});

for (const slug of ["counter-strike-2", "dayz"]) {
  test(slug + " offers the preview only for the matching base game", () => {
    assert.equal(controllerSupportFor(slug).kind, "unsupported");
    assert.ok(storeControlProfile({}, slug, "official").actions.length);
    assert.equal(storeControlProfile({}, slug, "custom"), null);
    assert.equal(storeControlProfile({store:"steam", storeId:"9999999999"}, slug), null);
  });
}
