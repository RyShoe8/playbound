// A Windows PC with most of PlayBound's third-party programs installed.
const path = require('node:path');
const { createBundledSoftware } = require('../../services/bundledSoftware');

module.exports = (appPath) => {
  const present = { dosbox: true, steamcmd: false, vigem: true };
  const later = (value) => new Promise(resolve => setTimeout(() => resolve(value), 400));
  const software = createBundledSoftware({
    platform: 'win32',
    java: { status: () => ({ installed: true, version: '17', javaBin: 'java.exe' }), ensureManagedJava: () => later({ ok: true }) },
    resolveSystemJava: () => null,
    dotnet: { DOTNET_MAJOR: 10, status: () => ({ installed: true, source: 'system', root: 'dotnet', major: 10 }), findManagedDotNetRoot: () => null },
    dosbox: {
      status: () => ({ installed: present.dosbox, dosBoxBin: 'dosbox.exe' }),
      ensureManagedDosBox: async () => { await later(); present.dosbox = true; return { ok: true }; },
      uninstall: async () => { await later(); present.dosbox = false; },
    },
    retroarch: { runtimeBinary: () => __filename, installedCores: () => ['mgba', 'snes9x'], coreBinary: () => __filename },
    steamcmd: { installed: () => present.steamcmd },
    virtualLan: { findCli: () => 'netbird.exe' },
    probeVigem: async () => ({ ok: false, reason: 'The driver did not answer. Try Reinstall, then restart your PC.' }),
    listUninstallEntries: async () => [
      { DisplayName: 'ViGEm Bus Driver', DisplayVersion: '1.22.0' }, { DisplayName: 'NetBird', DisplayVersion: '0.77.1' },
    ],
    sevenZipBinary: () => '7za.exe',
    resourcesDir: path.join(appPath, 'resources'),
    runtimesDir: '',
    graphics: require('../../services/graphicsEnhancements'),
    run: (file) => later({ code: 0, output: file.startsWith('java') ? 'openjdk version "17.0.13"' : 'Microsoft.WindowsDesktop.App 10.0.1 [x]' }),
  });
  let discord = { linked: false, clientId: null };
  let refusals = 1;
  return {
    'bundled-software-list': () => software.list(),
    'bundled-software-action': (_event, id, action) => software.perform(id, action),
    'get-discord-status': () => discord,
    'link-discord': () => { discord = { ...discord, linked: true, username: 'smoke', pings: false }; return { ok: true }; },
    // Refuses once, as Discord does for someone who has not joined the server.
    'set-discord-pings': (_event, on) => {
      if (on && refusals-- > 0) return { error: 'Join the PlayBound Discord first.' };
      discord = { ...discord, pings: on };
      return { pings: on };
    },
    'get-hardware-profile': () => ({ syncedAt: '2026-12-20T18:02:25Z', profile: {
      cpu: { displayName: 'Intel Core i3-10100F' }, gpus: [{ displayName: 'NVIDIA GeForce GTX 1650' }], primaryGpuIndex: 0,
      memory: { totalMB: 16384 }, storage: { installDrive: { mount: 'D:', freeMB: 442573 } }, os: { name: 'Microsoft Windows 10 Home', version: '10.0.19045' },
    } }),
  };
};
