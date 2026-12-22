"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");

function packaged(metadata) {
  const source = readFileSync(require.resolve("./preview"), "utf8");
  const box = {
    module: {},
    require(name) { assert.equal(name, "../package.json"); return metadata; },
    process: {env:{PLAYBOUND_PREVIEW:"1", PLAYBOUND_REDESIGN:"1"}}
  };
  runInNewContext(source, box);
  return box.module.exports;
}

test("stable packages ignore preview and redesign environment overrides", () => {
  const stable = packaged({});
  assert.equal(stable.redesign, false);
  assert.equal(stable.protocol, "playbound");
  assert.equal(stable.rendererArguments.length, 0);
});

test("the released redesign preserves stable identity and receives no preview argument", () => {
  const release = packaged({playboundRedesign:true});
  assert.equal(release.preview, false);
  assert.equal(release.applicationId, "gg.playbound.launcher");
  assert.equal(release.protocol, "playbound");
  assert.deepEqual([...release.rendererArguments], ["--pb-redesign"]);
});

test("an unsigned private preview stays separate from the public launcher", () => {
  const local = packaged({playboundPreview:true,playboundRedesign:true});
  assert.equal(local.applicationId, "gg.playbound.preview");
  assert.equal(local.protocol, "playbound-preview");
  assert.deepEqual([...local.rendererArguments], ["--pb-preview"]);
});
