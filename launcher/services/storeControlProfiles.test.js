"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { storeControlProfile } = require("./storeControlProfiles");
const { storeControllerSupport } = require("./storeControllerSupport");
const { resolveControlsAvailability } = require("./controlsAvailability");
const { createInputEngine } = require("./inputEngine");
const { VK } = require("./inputEngine/vkCodes");
const { BUTTON, emptyPadState } = require("./couch/protocol");
const coverage = require("./inputEngine/store-controller-coverage.json");
test("store declarations match exact IDs and do not promote utilities or unknown entries", () => {
  assert.equal(coverage.entries.filter(item => item.store === "steam").length, 100);
  assert.equal(coverage.entries.filter(item => item.store === "epic").length, 100);
  const pack = require("./inputEngine/store-controller-pack.json");
  for (const entry of pack.entries) {
    const selector = entry.selector;
    const record = { store: selector.store, storeId: selector.storeId, storeNamespace: selector.namespace, storeItemId: selector.itemIds?.[0], title: selector.titles?.[0] };
    const result = storeControllerSupport(record);
    if (entry.strategy === "native") {
      assert.equal(result?.kind, "native", entry.title);
      assert.equal(result.verified, false);
    } else assert.equal(result, null, entry.title);
  }
  assert.equal(storeControllerSupport({ store: "epic", storeId: "Fortnite" }), null);
  assert.equal(storeControllerSupport({ store: "steam", storeId: "7300", title: "Counter-Strike 2" }), null);
});
test("EA preview matching excludes sequels/remasters and requires the executable", () => {
  const record = { store: "ea", title: "Mass Effect™", exe: "C:\\EA Games\\Mass Effect\\Binaries\\MassEffect.exe" };
  assert.equal(storeControlProfile(record, "imported").gameSlug, "imported");
  assert.match(storeControlProfile({ ...record, title: "Mass Effect 2", exe: "MassEffect2.exe" }, "imported").name, /Mass Effect 2/);
  for (const override of [{ title: "Mass Effect Legendary Edition" }, { exe: "launcher.exe" }, { store: "gog" }]) {
    assert.equal(storeControlProfile({ ...record, ...override }, "imported"), null);
  }
});
test("imported profiles remain preview-only and do not share mutable settings", async () => {
  const record = { store: "steam", storeId: "17460" };
  const base = { platform: "win32", couchDisqualifies: false, hasControlsHost: true, fetchProfile: async () => null,
    bundledProfile: (slug, edition) => storeControlProfile(record, slug, edition), slug: "custom-steam-17460", editionSlug: "default" };
  assert.equal((await resolveControlsAvailability(base)).profile, null);
  const profile = (await resolveControlsAvailability({ ...base, allowPreview: true })).profile;
  assert.equal(profile.editionSlug, "default");
  profile.stickMouseSettings.sensitivity = 99;
  assert.notEqual(storeControlProfile(record, "x").stickMouseSettings.sensitivity, 99);
});
test("EA previews emit supported keys and release bindings when changing layers", () => {
  for (const id of ["17450", "17460"]) {
    const profile = storeControlProfile({ store: "steam", storeId: id }, "test");
    for (const action of profile.actions) if (action.output.type === "key") assert.ok(VK[action.output.vk], action.output.vk);
    const engine = createInputEngine(profile);
    const first = engine.tick({ ...emptyPadState(0), buttons: BUTTON.A }, 1 / 60);
    assert.ok(first.some(command => command.action === "down"));
    const layer = engine.tick({ ...emptyPadState(0), buttons: BUTTON.A | BUTTON.LB }, 1 / 60);
    assert.ok(layer.some(command => command.action === "up"));
    assert.ok(engine.releaseAll().every(command => command.action === "up"));
  }
});
