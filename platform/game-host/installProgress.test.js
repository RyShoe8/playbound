import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInstallProgress, volumeProgress } from "./installProgress.js";
import { volumeGame } from "./installationCache.js";
import { openRentalVolume, rentalVolumeIsCold, rentalVolumes } from "./provisionPrivateMaster.js";

const GB = 1e9;
function fixture(t, volumeFiles = () => null) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-progress-"));
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));
  const clock = { at: 1_000_000 };
  return { stateDir, clock, progress: createInstallProgress({ stateDir, now: () => clock.at, volumeFiles }) };
}

test("a shared download reports bytes, then an approximate ready time at its own speed", t => {
  const { clock, progress } = fixture(t);
  let left = 6 * GB;
  progress.begin("party-1", { gameSlug: "team-fortress-2", local: { total: 6 * GB, remaining: () => left } });
  // 6 GB at the usual 30 MB/s is 200 s, then 90 s to load.
  assert.deepEqual(progress.view("party-1"), { phase: "downloading", bytesDone: 0, bytesTotal: 6 * GB, readyAt: clock.at + 290_000 });
  clock.at += 100_000;
  left = 4 * GB;
  assert.deepEqual(progress.view("party-1"), { phase: "downloading", bytesDone: 2 * GB, bytesTotal: 6 * GB, readyAt: clock.at + 290_000 });
});

test("an archive that cannot be measured counts down instead of standing still, then stops guessing", t => {
  const { clock, progress } = fixture(t);
  progress.begin("party-1", { gameSlug: "barotrauma", local: { total: 3 * GB, remaining: () => 3 * GB } });
  const first = progress.view("party-1").readyAt;
  clock.at += 60_000;
  assert.equal(progress.view("party-1").readyAt, first);
  clock.at += 600_000;
  assert.equal(progress.view("party-1").readyAt, null);
});

test("a published volume has no size until its restore begins and keeps its total when it ends", t => {
  let file = null;
  const { clock, progress } = fixture(t, () => file);
  const install = progress.begin("server-1", { gameSlug: "tf2-classified", volumes: ["playbound-isolated-tf2-classified-data-v1"] });
  assert.deepEqual(progress.view("server-1"), { phase: "downloading", bytesDone: 0, bytesTotal: null, readyAt: null });
  file = { bytes: 2.7 * GB, total: 27 * GB };
  clock.at += 100_000;
  // 24.3 GB left at 27 MB/s, 100 s to verify 27 GB, 90 s to load.
  assert.deepEqual(progress.view("server-1"), { phase: "downloading", bytesDone: 2.7 * GB, bytesTotal: 27 * GB, readyAt: clock.at + 1_090_000 });
  file = null;
  install.volumeReady("playbound-isolated-tf2-classified-data-v1");
  assert.equal(progress.view("server-1").bytesDone, 27 * GB);
  install.loading();
  assert.deepEqual(progress.view("server-1"), { phase: "starting", bytesDone: null, bytesTotal: null, readyAt: clock.at + 190_000 });
});

test("the usual start time is learned from ordinary starts and survives an agent restart", t => {
  const { stateDir, clock, progress } = fixture(t);
  let install = progress.begin("a", { gameSlug: "openttd" });
  install.loading();
  clock.at += 12_000;
  install.finish();
  assert.equal(progress.view("a"), null);
  // Verifying fresh files is slower than usual, and a failure is not a start.
  install = progress.begin("b", { gameSlug: "openttd", volumes: ["playbound-isolated-openttd-data-v1"] });
  install.loading(); clock.at += 300_000; install.finish();
  install = progress.begin("c", { gameSlug: "openttd" });
  install.loading(); clock.at += 300_000; install.finish("did not bind");
  const restarted = createInstallProgress({ stateDir, now: () => clock.at });
  restarted.begin("d", { gameSlug: "openttd" });
  assert.equal(restarted.view("d").readyAt, clock.at + 12_000);
});

test("failures are listed for a while, and an older start cannot overwrite a newer one", t => {
  const { clock, progress } = fixture(t);
  const first = progress.begin("party-1", { gameSlug: "openttd" });
  progress.begin("party-1", { gameSlug: "openra" });
  first.finish("late failure");
  assert.equal(progress.list()["party-1"].status, "pending");
  progress.begin("party-2", { gameSlug: "openttd" }).finish("no port");
  assert.deepEqual(progress.list()["party-2"], { status: "failed", error: "no port", at: clock.at });
  assert.equal(progress.view("party-2"), null);
  clock.at += 31 * 60_000;
  assert.equal(progress.list()["party-2"], undefined);
});

test("volume progress files are validated", t => {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), "pb-volumes-"));
  t.after(() => fs.rmSync(cache, { recursive: true, force: true }));
  const name = "playbound-isolated-rust-data-v1";
  fs.mkdirSync(path.join(cache, ".progress"));
  const write = value => fs.writeFileSync(path.join(cache, ".progress", name + ".json"), value);
  assert.equal(volumeProgress(name, cache), null);
  write('{"bytes":5,"total":10}');
  assert.deepEqual(volumeProgress(name, cache), { bytes: 5, total: 10 });
  for (const bad of ["", "{", '{"bytes":-1,"total":10}', '{"bytes":1,"total":0}', "null"]) {
    write(bad);
    assert.equal(volumeProgress(name, cache), null);
  }
  assert.equal(volumeProgress("../../etc", cache), null);
  assert.equal(rentalVolumeIsCold(name, cache), true);
  fs.mkdirSync(path.join(cache, name));
  assert.equal(rentalVolumeIsCold(name, cache), false);
});

test("a rental's on-demand folders are found by name and opened outside this process", async () => {
  const mounts = () => ["/usr/local/libexec/playbound-isolated-tf2-classified-data-v1", "/usr/local/libexec/playbound-isolated-cs2-data-v1",
    "/usr/local/libexec/playbound-isolated-xonotic-engine-v1", "/usr/local/libexec/other"]
    .map(root => `36 25 0:30 / ${root} rw - autofs systemd-1 rw`).join("\n") +
    "\n40 25 0:30 / /usr/local/libexec/playbound-isolated-openra-data-v1 ro - ext4 /dev/sda1 ro";
  assert.deepEqual(rentalVolumes("tf2-classified", volumeGame, mounts), ["playbound-isolated-tf2-classified-data-v1"]);
  assert.deepEqual(rentalVolumes("counter-strike-2", volumeGame, mounts), ["playbound-isolated-cs2-data-v1"]);
  // A folder that is still local is an ordinary directory, not an automount.
  assert.deepEqual(rentalVolumes("openra", volumeGame, mounts), []);
  assert.deepEqual(rentalVolumes("xonotic", volumeGame, mounts), []);
  assert.deepEqual(rentalVolumes("openra", volumeGame, () => { throw Error("unavailable"); }), []);
  const calls = [];
  await openRentalVolume("playbound-isolated-cs2-data-v1", async (...args) => { calls.push(args); });
  assert.deepEqual(calls[0].slice(0, 2), ["/usr/bin/stat", ["--", "/usr/local/libexec/playbound-isolated-cs2-data-v1/profile.json"]]);
  await assert.rejects(openRentalVolume("x", async () => { throw Error("Command failed: secret path"); }), /could not be downloaded/);
});
