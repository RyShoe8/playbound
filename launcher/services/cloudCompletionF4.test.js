const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const locations = require('./saveLocations');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-F4-retroarch.requires-launcher.json');
const current = require('../../platform/scripts/catalog-waves/cloud-completion-F4-retroarch.public.json');

for (const [slug, core, driverName, files] of [
  ['deadeus', 'gambatte', undefined, ['selected-ROM.srm']],
  ['baseball-stars-2', 'fbneo', 'bstars2', ['bstars2.fs', 'bstars2.memcard']],
  ['soccer-brawl', 'fbneo', 'socbrawl', ['socbrawl.fs', 'socbrawl.memcard']],
]) test(`${slug}: actual gated wave binds only matching identity and exact derived filter`, () => {
  const op = wave.operations.find(op => op.key === slug);
  const fixes = op.set['launcherInstall.fixes'];
  assert.deepEqual(op.expected['launcherInstall.fixes'], current[slug].install.data.fixes);
  assert.deepEqual(fixes.saves.win32.path, { requires: 'effective-retroarch', path: { core, ...(driverName ? { driverName } : {}) } });
  const ctx = { platform: 'win32', fixes, executable: path.join(os.tmpdir(), 'retroarch.exe') };
  assert.equal(locations.saveDirFor(slug, ctx), null);
  const binding = { ok: true, descriptor: { core, driverName },
    directory: path.join(os.tmpdir(), 'pb-catalog-f4', slug), filter: { files }, assertCurrent() {} };
  const bound = { ...ctx, retroArchSaveBinding: binding };
  assert.equal(locations.saveDirFor(slug, bound), binding.directory);
  assert.deepEqual(locations.policyFor(slug, bound).filter.files, files);
  for (const descriptor of [{ core: 'other', driverName }, { core, driverName: 'bstars' }]) {
    assert.equal(locations.saveDirFor(slug, { ...bound, retroArchSaveBinding: { ...binding, descriptor } }), null);
  }
  for (const platform of ['darwin', 'linux']) assert.equal(locations.saveDirFor(slug, { ...bound, platform }), null);
  const before = { ...(op.expected['launcherInstall.fixes'] || {}) }, after = { ...fixes };
  delete before.saves; delete after.saves;
  assert.deepEqual(after, before);
});
