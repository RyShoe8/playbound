"use strict";

// Run with node scripts/check-live-bindings.cjs slug [slug:edition ...].
// Read-only. No input leaves the simulated engine.
const assert = require("node:assert/strict");
const { createInputEngine } = require("../services/inputEngine");
const { resolveControlsAvailability } = require("../services/controlsAvailability");
const { VK } = require("../services/inputEngine/vkCodes");
const { BUTTON } = require("../services/couch/protocol");
const axes = { LEFT_UP: {ly:-1}, LEFT_DOWN: {ly:1}, LEFT_LEFT: {lx:-1}, LEFT_RIGHT: {lx:1}, LT: {lt:1}, RT: {rt:1} };

async function check(target) {
  const [slug, editionSlug] = target.split(":");
  const url = new URL("https://playbound.club/api/launcher/control-profile/" + encodeURIComponent(slug));
  if (editionSlug) url.searchParams.set("edition", editionSlug);
  const { profile, reason } = await resolveControlsAvailability({
    platform: "win32", hasControlsHost: true, slug, editionSlug,
    bundledProfile: () => null, fetchProfile: async () => {
      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      assert.ok(response.ok, "HTTP " + response.status);
      return (await response.json()).profile;
    },
  });
  assert.ok(profile, reason);
  assert.equal(profile.gameSlug, slug);
  if (profile.editionSlug) assert.equal(profile.editionSlug, editionSlug);
  const engine = createInputEngine(profile);
  const tick = frame => engine.tick({buttons:0,lx:0,ly:0,rx:0,ry:0,lt:0,rt:0,...frame}, 1/60);
  assert.deepEqual(tick({}), []);
  assert.ok(profile.bindings.length);
  assert.equal(new Set(profile.bindings.map(b => b.physicalInput)).size, profile.bindings.length);
  for (const {physicalInput, actionId} of profile.bindings) {
    const frame = axes[physicalInput] || {buttons:BUTTON[physicalInput]};
    const out = profile.actions.find(a => a.id === actionId).output;
    const wheel = out.type === "mouseWheel";
    const cmd = out.type === "key" ? {cmd:"key",vk:VK[out.vk]} : {cmd:"mouseButton",button:out.button};
    if (out.type === "key") assert.ok(cmd.vk);
    assert.deepEqual(tick(frame), [wheel ? {cmd:"mouseWheel",delta:out.delta} : {...cmd,action:"down"}]);
    assert.deepEqual(tick(frame), []);
    assert.deepEqual(tick({}), wheel ? [] : [{...cmd,action:"up"}]);
  }
  if (profile.stickMouseSettings?.enabled !== false) {
    assert.ok(tick({rx:1}).some(c => c.cmd === "mouseMove" && c.dx > 0));
  }
  if (slug === "tes-arena") {
    assert.ok(tick({rt:1,rx:1}).some(c => c.cmd === "mouseButton" && c.button === "right" && c.action === "down"));
    assert.ok(tick({rt:1,rx:1}).some(c => c.cmd === "mouseMove" && c.dx > 0));
  }
  console.log(target, profile.bindings.length, "bindings passed");
}
(async () => {
  const targets = process.argv.slice(2);
  assert.ok(targets.length, "Pass game slugs to check");
  for (const target of targets) {
    try { await check(target); }
    catch (error) { console.error(target, error.message); process.exitCode = 1; }
  }
})();
