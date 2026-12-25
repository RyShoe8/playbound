import test from "node:test";
import assert from "node:assert/strict";
import {archivedSteamBuild, inventoryProbe, prepareVolume, volumeRevision} from "./provisionPrivateMaster.js";
import {binaryVolume, linkedVolume, volumeName} from "./volumeLinks.js";

const directory = "playbound-isolated-project-zomboid-data-v1";
const root = "/usr/local/libexec/" + directory;
const binaries = [root + "/jre64/bin/java"];
const mounted = inventoryProbe(() => "12 7 0:32 / " + root + " rw - autofs systemd-1 rw");
const receipt = {directory, verifiedAt:"2026-12-01", sha256:"a".repeat(64)};

test("Arma 3 accepts only the portable package pinned by the VPS provisioner", async () => {
  const { readFileSync } = await import("node:fs");
  const provisioner = readFileSync(new URL("./tools/provision-rogly-master.py", import.meta.url), "utf8");
  const binary = "/usr/local/libexec/playbound-isolated-arma-3-data-v1/arma3server_x64";
  const entry = {directory:"portable-arma-3",sha256:"74476e115304490df2dc6f9afa09c216ed283484b471bde34d4f47b2295f8a47",
    key:"artifacts/server-masters/v1/portable/portable-arma-3/2a0397af2d343badf97940a2b1ba11ef8dcd53bfb76692b1ce58bf832d18b7ae/linux.tar.zst",bytes:2785164305,verifiedAt:"2026-12-01"};
  for (const pin of [entry.sha256, String(entry.bytes), entry.key.split("/").at(-2)]) assert.ok(provisioner.includes(pin));
  const check = candidate => volumeRevision("arma-3",[binary],()=>true, file => {
    if (file === "/var/lib/playbound-master-receipts/portable-arma-3.json") return JSON.stringify(candidate);
    throw Error("unexpected path");
  });
  assert.equal(check(entry),"volume-"+entry.sha256);
  for (const change of [{directory:"other"},{sha256:"a".repeat(64)},{bytes:123},{key:"other"},{verifiedAt:null}]) {
    assert.equal(check({...entry,...change}), null);
  }
});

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
