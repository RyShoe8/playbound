"use strict";

const path = require("node:path");

function folderKey(folder) {
  if (!folder) return "";
  if (/^[a-z]:[\\/]/i.test(folder)) return path.win32.resolve(folder).toLowerCase();
  return path.resolve(folder);
}

// The folder is local metadata only. Older Windows profiles recorded just the drive.
function profileFolderChanged(settings) {
  const dir = settings.gamesDir || "";
  if (settings.hardwareProfileGamesDir != null) {
    return folderKey(settings.hardwareProfileGamesDir) !== folderKey(dir);
  }
  if (!dir || !settings.hardwareProfile) return false;
  const mount = settings.hardwareProfile.storage?.installDrive?.mount;
  return !mount || !/^[a-z]:[\\/]/i.test(dir) ||
    path.win32.parse(dir).root.slice(0, 2).toLowerCase() !== mount.slice(0, 2).toLowerCase();
}

function invalidateInstallProfile(settings) {
  delete settings.hardwareProfile;
  delete settings.hardwareProfileCollectedAt;
  delete settings.hardwareProfileSyncedAt;
  delete settings.hardwareProfileGamesDir;
}

/**
 * Whether to scan this PC's hardware and upload it.
 *
 * Once a profile is stored on the account, the launcher and website read that
 * stored copy; re-detecting is the player's choice (Resync). This used to
 * re-scan on the first launch of every day and on every sign-in, which is
 * slow (systeminformation) and made the "will this run" panels flicker
 * through loading states for facts that had not changed. A different account
 * signing in on this PC still gets its own first sync.
 */
function shouldSyncHardwareProfile(settings, force = false, account = null) {
  if (force) return true;
  if (!settings?.launcherToken) return false;
  if (!settings.hardwareProfileSyncedAt || !settings.hardwareProfile) return true;
  if (profileFolderChanged(settings)) return true;
  if (account && settings.hardwareProfileSyncedFor && settings.hardwareProfileSyncedFor !== account) return true;
  return false;
}

module.exports = { shouldSyncHardwareProfile, profileFolderChanged, invalidateInstallProfile };
