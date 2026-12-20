"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { shouldSyncHardwareProfile } = require("./hardwareSync");

const synced = {
  launcherToken: "t",
  hardwareProfile: { cpu: {} },
  hardwareProfileSyncedAt: "2026-09-01T10:00:00.000Z",
  hardwareProfileSyncedFor: "me@example.com",
};

test("scans a PC that has never been synced", () => {
  assert.equal(shouldSyncHardwareProfile({ launcherToken: "t" }), true);
});

test("never re-scans a stored profile on its own, however old", () => {
  assert.equal(shouldSyncHardwareProfile(synced), false);
  assert.equal(shouldSyncHardwareProfile(synced, false, "me@example.com"), false);
});

test("Resync always scans", () => {
  assert.equal(shouldSyncHardwareProfile(synced, true), true);
});

test("a different account on this PC gets its own first sync", () => {
  assert.equal(shouldSyncHardwareProfile(synced, false, "friend@example.com"), true);
});

test("nothing to sync while signed out", () => {
  assert.equal(shouldSyncHardwareProfile({ ...synced, launcherToken: null }), false);
});

const { invalidateInstallProfile, profileFolderChanged } = require("./hardwareSync");
const { resolveInstallDrive } = require("../hardware");

test("repairs an existing C: scan after switching to D: and keeps the repaired profile", () => {
  const settings = { ...synced, gamesDir: "D:\\Games", hardwareProfile: { storage: { installDrive: { mount: "C:" } } } };
  assert.equal(shouldSyncHardwareProfile(settings), true);
  settings.hardwareProfileGamesDir = "d:\\games\\";
  settings.hardwareProfile.storage.installDrive.mount = "D:";
  assert.equal(shouldSyncHardwareProfile(settings), false);
  settings.gamesDir = "E:\\Games";
  assert.equal(profileFolderChanged(settings), true);
  invalidateInstallProfile(settings);
  assert.equal(settings.hardwareProfile, undefined);
  assert.equal(settings.hardwareProfileSyncedAt, undefined);
  assert.equal(shouldSyncHardwareProfile(settings), true);
  assert.equal(settings.gamesDir, "E:\\Games");
});

test("uses the selected drive and never substitutes the system drive", () => {
  const volumes = [{ mount: "C:", available: 1048576 }, { mount: "D:", available: 5242880 }];
  const noStat = () => { throw Error("unavailable"); };
  assert.equal(resolveInstallDrive("d:\\Games", volumes, noStat).freeMB, 5);
  assert.equal(resolveInstallDrive("E:\\Games", volumes, noStat).freeMB, null);
  assert.equal(resolveInstallDrive("D:\\Games", volumes, dir => {
    assert.equal(dir, "D:\\Games");
    return { bavail: 8, blocks: 16, bsize: 1048576 };
  }).freeMB, 8);
});

test("selects the deepest matching volume even if the destination does not exist yet", () => {
  const drive = resolveInstallDrive("/mnt/games/new", [{ mount: "/" }, { mount: "/mnt/game" }, { mount: "/mnt/games" }], dir => {
    if (dir.endsWith("/new")) throw Object.assign(Error(), { code: "ENOENT" });
    return { bavail: 16, blocks: 32, bsize: 1048576 };
  });
  assert.equal(drive.mount, "/mnt/games");
  assert.equal(drive.freeMB, 16);
});
