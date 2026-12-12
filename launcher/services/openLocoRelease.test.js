"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { openLocoReleaseAsset } = require("./openLocoRelease");

const suffixes = ["windows-x64-symbols.zip", "windows-win32-symbols.zip", "windows-portable-win32.zip",
  "windows-portable-x64.zip", "linux-x64.AppImage", "macos-arm64.zip"];
const release = { tag_name: "v26.12", assets: suffixes.map(suffix => ({ name: "OpenLoco-v26.12-" + suffix })) };

test("OpenLoco resolves the playable v26.12 package for each supported host", () => {
  for (const [platform, arch, expected] of [
    ["win32","x64",3], ["win32","ia32",2], ["win32","arm64",3], ["linux","x64",4], ["darwin","arm64",5],
  ]) assert.equal(openLocoReleaseAsset(release, platform, arch), release.assets[expected]);
});

test("an unsupported host or incomplete release never receives another platform or debug symbols", () => {
  assert.equal(openLocoReleaseAsset(release, "darwin", "x64"), null);
  assert.equal(openLocoReleaseAsset(release, "linux", "arm64"), null);
  assert.equal(openLocoReleaseAsset({...release, assets:release.assets.slice(0,2)}, "win32","x64"), null);
  assert.equal(openLocoReleaseAsset({...release, tag_name:"v27.01"}, "win32","x64"), null);
});
