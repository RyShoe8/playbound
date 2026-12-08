'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const locations = require('./saveLocations');
const { mergeFixes } = require('./launchFixes/catalogFixes');
const { createVerifiedLaunchContext } = require('./verifiedLaunchRoot');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-F6.json');
const report = require('../../platform/scripts/catalog-waves/cloud-completion-F6.research.json');
const captured = require('../../platform/scripts/catalog-waves/cloud-completion-F6.public.json');

test('F6 is an explicit reviewed no-op, with exact guards for all three editions', () => {
  assert.deepEqual(wave.operations, []);
  assert.deepEqual(report.entries.map(e => e.key).sort(), [
    'deus-ex-goty-edition/gmdx', 'deus-ex-goty-edition/playbound-hx-coop', 'stalker-anomaly/gamma',
  ]);
  for (const entry of report.entries) {
    const original = captured.editions.find(e => e.key === entry.key);
    assert.deepEqual(entry.expected, { installConfig: original.installConfig });
    assert.ok(entry.sourceConclusion && entry.requiredCapability && entry.platformLimits);
    assert.equal(original.installConfig.playbound_installer.fixes.saves, false);
  }
  assert.equal(report.validation.gameplayTested, false);
  assert.equal(report.validation.syntheticRestoreClaim, false);
});

for (const entry of report.entries) {
  test(`${entry.key}: reviewed opt-out defeats unrelated parent saves on every platform`, () => {
    const editionFixes = entry.expected.installConfig.playbound_installer.fixes;
    const before = JSON.stringify(editionFixes);
    for (const platform of ['win32', 'darwin', 'linux']) {
      const parent = { saves: { [platform]: { path: '%HOME%/unrelated-base-save', verified: 'synthetic base only' } } };
      const ctx = { platform, home: path.resolve('synthetic-home'), executable: path.resolve('synthetic-game.exe'), fixes: mergeFixes(parent, editionFixes) };
      assert.equal(locations.saveDirFor(entry.key.split('/')[0], ctx), null);
      assert.equal(locations.supportsCloudSaves(entry.key.split('/')[0], ctx), false);
    }
    assert.equal(JSON.stringify(editionFixes), before);
  });
}

test('existing XR ownership capability cannot certify GMDX, HX, Anomaly or GAMMA launchers', () => {
  for (const executable of ['System/GMDX_AE.exe', 'System/HX.exe', 'AnomalyLauncher.exe',
    'bin/AnomalyDX11EXE.exe', 'bin/AnomalyDX9EXE.exe', '.Grok\'s Modpack Installer/G.A.M.M.A. Launcher.exe']) {
    assert.equal(createVerifiedLaunchContext({ executable: path.resolve(executable), gameSlug: 'synthetic-edition', args: [], platform: 'win32' }), null);
  }
});
