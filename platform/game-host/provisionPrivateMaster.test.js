import test from "node:test";
import assert from "node:assert/strict";
import {archivedSteamBuild, inventoryProbe, prepareVolume, volumeRevision} from "./provisionPrivateMaster.js";
import {binaryVolume, linkedVolume, volumeName} from "./volumeLinks.js";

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
  let touched = false, opened;
  const stat = async () => {touched=true;return {isFile:()=>true};};
  assert.equal(await prepareVolume("other",binaries,()=>false,stat),null);
  await assert.rejects(prepareVolume("other",binaries,mounted,stat),/receipt/);
  assert.equal(touched,false);
  const revision = await prepareVolume("project-zomboid",binaries,mounted,stat,()=>JSON.stringify(receipt),async name=>{opened=name;});
  assert.equal(opened,directory);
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

test("a link to a published volume is recognized without reading through it", () => {
  const games = "/opt/playbound-host/games", volume = "playbound-isolated-tf2-classified-data-v1";
  const reads = [];
  const readlink = file => {
    reads.push(file);
    if (file === games + "/tf2-classified") return "/usr/local/libexec/" + volume;
    if (file === games + "/elsewhere") return "/srv/elsewhere";
    throw Object.assign(Error("not a link"), {code:"EINVAL"});
  };
  assert.equal(linkedVolume(games, "tf2-classified", readlink), volume);
  assert.equal(linkedVolume(games, "elsewhere", readlink), null);
  assert.equal(linkedVolume(games, "openttd", readlink), null);
  const volumeOf = file => binaryVolume(file, games, readlink);
  const server = games + "/tf2-classified/srcds_linux64";
  assert.equal(volumeOf(server), volume);
  assert.equal(volumeOf("/usr/games/openttd"), null);
  assert.equal(volumeName("/usr/local/libexec/" + volume), volume);
  const asleep = inventoryProbe(() => "12 7 0:32 / /usr/local/libexec/" + volume + " rw - autofs systemd-1 rw", volumeOf);
  assert.equal(asleep([server]), true);
  assert.equal(asleep([games + "/openttd/openttd"]), false);
  const linkReceipt = JSON.stringify({directory:volume, verifiedAt:"2026-12-01", sha256:"b".repeat(64)});
  assert.equal(volumeRevision("tf2-classified", [server], asleep, () => linkReceipt, volumeOf), "volume-" + "b".repeat(64));
  // Only the link in the games folder is ever read, never a path inside it.
  assert.ok(reads.every(file => file.split("/").length === games.split("/").length + 1));
  reads.length = 0;
  assert.equal(inventoryProbe(() => "", volumeOf)([server]), false);
  assert.deepEqual(reads, []);
});
