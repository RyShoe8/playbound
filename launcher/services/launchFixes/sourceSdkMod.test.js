"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { inspectMod, launchPlan, isModMarker } = require("./sourceSdkMod");
const { refreshEditionFixes } = require("./refresh");

const fixes = { sourceSdk2013Mod: "pf2" };
function fixture(t, platform = "win32") {
  const steamRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pb sdk "));
  t.after(() => fs.rmSync(steamRoot, { recursive: true, force: true }));
  const secondary = path.join(steamRoot, "another library");
  const file = (name, data = "fixture") => {
    const target = path.join(steamRoot, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
    return target;
  };
  const steam = file(platform === "win32" ? "steam.exe" : "steam.sh");
  const image = platform === "win32" ? "hl2.exe" : "hl2_linux";
  const sdk = file("another library/steamapps/common/Source SDK Base 2013 Multiplayer/" + image);
  const manifest = file("another library/steamapps/appmanifest_243750.acf",
    '"appid" "243750"\n"StateFlags" "4"\n"installdir" "Source SDK Base 2013 Multiplayer"\n"BetaKey" "previous2021"');
  const mod = "steamapps/sourcemods/pf2/";
  const marker = file(mod + "gameinfo.txt", "\tSteamAppId\t243750 // Source SDK Base 2013 Multiplayer\r\n");
  const client = file(mod + (platform === "win32" ? "bin/client.dll" : "bin/client.so"));
  const cfg = file(mod + "cfg/config.cfg", "player settings");
  return { options: { steamRoot, platform, libraryRoots: [steamRoot, secondary] }, marker,
    client, cfg, steam, image, sdk, manifest };
}

for (const platform of ["win32", "linux"]) test(platform + " uses the installed mod and never registers or edits the shared runtime", t => {
  const { options, marker, cfg, steam, image, sdk } = fixture(t, platform);
  assert.equal(inspectMod("pf2", options), marker);
  assert.equal(isModMarker(marker), true);
  assert.equal(isModMarker(sdk), false);
  for (const installed of [marker, sdk]) {
    assert.deepEqual(launchPlan(fixes, installed, options), {
      steam, image, args: ["-applaunch","243750","-game", path.dirname(marker),
        ...(platform === "linux" ? ["-steam","-steam"] : [])],
    });
  }
  assert.equal(fs.readFileSync(cfg, "utf8"), "player settings");
  assert.equal(fs.readFileSync(sdk, "utf8"), "fixture");
});

test("SDK alone, wrong client, dedicated assets and untrusted directories are not installed games", t => {
  const { options, marker, client } = fixture(t);
  for (const folder of ["../pf2", "pf2 +exec", "tf", "", true, "-game"]) assert.equal(inspectMod(folder, options), null);
  assert.equal(inspectMod("pf2", { ...options, platform: "linux" }), null);
  fs.unlinkSync(client);
  assert.equal(inspectMod("pf2", options), null);
  fs.writeFileSync(client, "client");
  fs.writeFileSync(marker, "// SteamAppId 243750\nSteamAppId 440");
  assert.equal(inspectMod("pf2", options), null);
  fs.unlinkSync(marker);
  assert.throws(() => launchPlan(fixes, marker, options), /sourcemods/);
});

test("refuses a missing SDK and guides the player to the required beta", t => {
  const { options, marker, manifest, sdk } = fixture(t);
  fs.writeFileSync(manifest, fs.readFileSync(manifest, "utf8").replace("previous2021", "public"));
  assert.throws(() => launchPlan(fixes, marker, options), /previous2021/);
  fs.unlinkSync(sdk);
  assert.throws(() => launchPlan(fixes, marker, options), /Tools library/);
});

test("online revocation survives an offline launch and an edition may opt out", async t => {
  const { options, marker } = fixture(t);
  const get = (gameFixes, cachedEditionFixes, loadEdition) =>
    refreshEditionFixes({ gameFixes, cachedEditionFixes, editionSlug:"other", loadEdition });
  const offline = async () => { throw Error("offline"); };
  const active = await get(null, fixes, offline);
  assert.equal(launchPlan(active.fixes, marker, options).image, "hl2.exe");
  const removed = await get(null, fixes, async () => ({}));
  const again = await get(null, removed.editionFixes, offline);
  const override = await get(fixes, { sourceSdk2013Mod: false }, offline);
  for (const result of [removed, again, override]) {
    assert.throws(() => launchPlan(result.fixes, marker, options), /no longer/);
    assert.equal(launchPlan(result.fixes, "another.exe", options), null);
  }
});
