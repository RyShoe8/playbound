import test from "node:test";
import assert from "node:assert/strict";
import {archivedSteamBuild, inventoryProbe, prepareVolume, volumeRevision} from "./provisionPrivateMaster.js";

const directory = "playbound-isolated-project-zomboid-data-v1";
const root = "/usr/local/libexec/" + directory;
const binaries = [root + "/jre64/bin/java"];
const mounted = inventoryProbe(() => "12 7 0:32 / " + root + " rw - autofs systemd-1 rw");
const receipt = {directory, verifiedAt:"2026-12-01", sha256:"a".repeat(64)};

test("inventory checks mount metadata without starting a download", () => {
  assert.equal(mounted(binaries), true);
  assert.equal(mounted([root + "-other/java"]), false);
  assert.equal(mounted(["/tmp/java"]), false);
  assert.equal(volumeRevision("project-zomboid",binaries,mounted,()=>JSON.stringify(receipt)), "volume-"+receipt.sha256);
  for (const invalid of [{directory:"different"},{sha256:""},{verifiedAt:null}]) {
    assert.equal(volumeRevision("project-zomboid",binaries,mounted,()=>JSON.stringify({...receipt,...invalid})), null);
  }
});
test("only an explicit launch awaits a verified private binary", async () => {
  let touched = false;
  const stat = async () => {touched=true;return {isFile:()=>true};};
  assert.equal(await prepareVolume("other",binaries,()=>false,stat),null);
  await assert.rejects(prepareVolume("other",binaries,mounted,stat),/receipt/);
  assert.equal(touched,false);
  const revision = await prepareVolume("project-zomboid",binaries,mounted,stat,()=>JSON.stringify(receipt));
  assert.equal(touched,true);
  assert.equal(revision,"volume-"+receipt.sha256);
});

test("archived build numbers come only from the server's own Steam app", () => {
  const catalog = {games:{rust:"steam",openra:"portable"},steamBuilds:{rust:{"appmanifest_258550.acf":"123"},openra:{"appmanifest_1.acf":"5"}}};
  assert.equal(archivedSteamBuild("rust",258550,catalog),"123");
  assert.equal(archivedSteamBuild("rust",1007,catalog),undefined);
  assert.equal(archivedSteamBuild("openra",1,catalog),undefined);
  assert.equal(archivedSteamBuild("rust",258550,{games:{rust:"steam"}}),undefined);
  assert.equal(archivedSteamBuild("rust",258550,null),undefined);
});
