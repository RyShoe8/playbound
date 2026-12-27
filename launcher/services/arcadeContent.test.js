"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { archiveDriver, drivers, locateFilter, cartridgeInstallFilter, validateSelection } = require("./arcadeContent");
const saves = require("./saveLocations");
const { coreForExtension } = require("./ManagedRetroArch");

for (const [slug, driver] of Object.entries(drivers)) {
  test(slug + ": exact arcade selection only, no store-wrapper fallback", () => {
    const executable = "C:\\Games\\" + driver + ".zip";
    const ctx = { executable, platform: "win32", fixes: null };
    assert.equal(archiveDriver(slug, executable), driver);
    assert.deepEqual(saves.effectiveRetroArchRuleFor(slug, ctx), {core:"fbneo", driverName:driver});
    assert.equal(saves.saveDirFor(slug, ctx), null);
    for (const other of ["other.zip", driver+".exe", driver+".zip.exe", "kof97.zip"]) {
      assert.throws(() => validateSelection(slug, other));
      assert.equal(saves.supportsCloudSaves(slug, {...ctx, executable:other}), false);
    }
    assert.equal(saves.supportsCloudSaves(slug, {...ctx, platform:"linux"}), false);
    assert.equal(saves.supportsCloudSaves(slug, {...ctx, fixes:{saves:{win32:false}}}), false);
    assert.equal(saves.supportsCloudSaves(slug, {...ctx, retroArchLaunch:{romPath:executable,core:"fbneo",driverName:"other"}}), false);
  });
}
test("Global Match never borrows the arcade save", () => {
  const slug = "the-king-of-fighters-97-global-match";
  assert.equal(locateFilter(slug), null);
  assert.equal(saves.supportsCloudSaves(slug, {platform:"win32", executable:"kof97.zip", fixes:null}), false);
});
test("local install opens a Windows cartridge picker without replacing a store or an edition", () => {
  const entry = {slug:"hindstrike-homebrew-retroarch", kind:"external"};
  assert.deepEqual(cartridgeInstallFilter(entry, "win32").extensions, ["sfc", "smc"]);
  for (const platform of ["linux", "darwin"]) assert.equal(cartridgeInstallFilter(entry, platform), null);
  for (const change of [{url:"https://example.org"}, {steamAppId:"42"}, {enabled:false},
    {browserPlayable:true}, {slug:"soccer-brawl"}, {kind:"direct-zip"}, {slug:"other"}]) {
    assert.equal(cartridgeInstallFilter({...entry,...change}, "win32"), null);
  }
  assert.throws(() => validateSelection(entry.slug, "Hind Strike.exe"));
});

test("Hind Strike uses SNES content only", () => {
  const slug = "hindstrike-homebrew-retroarch";
  for (const ext of locateFilter(slug).extensions) {
    assert.equal(coreForExtension(ext), "snes9x");
    const executable="Hind Strike (USA)."+ext;
    validateSelection(slug, executable);
    const ctx={platform:"win32", executable, fixes:null};
    assert.deepEqual(saves.effectiveRetroArchRuleFor(slug,ctx),{core:"snes9x"});
    for(const file of ["other.sfc","Hind Strike.exe","Hind Strike.srm"])
      assert.equal(saves.effectiveRetroArchRuleFor(slug,{...ctx,executable:file}) == null,true);
    assert.equal(saves.supportsCloudSaves(slug,{...ctx,fixes:{saves:false}}),false);
  }
  for (const f of ["other.sfc","hindstrike.zip","hindstrike.sfc.cmd"]) assert.throws(()=>validateSelection(slug, f));
});
