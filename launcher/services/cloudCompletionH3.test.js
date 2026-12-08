'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-H3.json');
const evidence = require('../../platform/scripts/catalog-waves/cloud-completion-H3.research.json');
const publicRows = require('../../platform/scripts/catalog-waves/cloud-completion-H3.public.json');
const locations = require('./saveLocations');
const { mergeFixes } = require('./launchFixes/catalogFixes');
const field = 'installConfig.playbound_installer.fixes';

test('H3 resolves all three audits and guards only preservation of current opt-outs', () => {
  assert.deepEqual(wave, { id: null, operations: [] });
  assert.equal(evidence.reviewedGuards.length, 3);
  assert.deepEqual(evidence.reviewedGuards.map(o => o.key), evidence.scope);
  for (const op of evidence.reviewedGuards) {
    const [game, edition] = op.key.split('/');
    const current = publicRows.find(r => r.slug === game).editions.editions.find(r => r.slug === edition);
    assert.deepEqual(Object.keys(op.expected), [field]);
    assert.deepEqual(op.expected[field], current.installConfig.playbound_installer.fixes);
    assert.equal(op.expected[field].saves, false);
    const result = evidence.outcomes.find(o => o.key === op.key);
    assert.equal(result.status, 'blocked-safe');
    assert.ok(result.blocker && result.requirement && result.root);
    for (const id of result.sources) assert.match(evidence.sources[id].url, /^https:\/\//);
  }
  assert.equal(evidence.packageEvidence.length, 5);
  for (const file of evidence.packageEvidence) assert.match(file.sha256, /^[a-f0-9]{64}$/);
});

test('H3 opt-outs block base-profile inheritance on every host platform', t => {
  locations.setCatalogResolver((_slug, context) => context.fixes);
  t.after(() => locations.setCatalogResolver(() => null));
  for (const op of evidence.reviewedGuards) {
    const slug = op.key.split('/')[0];
    const base = publicRows.find(r => r.slug === slug).install.fixes;
    for (const platform of ['win32', 'darwin', 'linux']) {
      const context = { platform, installDir: __dirname, executable: path.join(__dirname, 'game.exe'), fixes: mergeFixes(base, op.expected[field]) };
      assert.equal(locations.supportsCloudSaves(slug, context), false);
      assert.equal(locations.saveDirFor(slug, context), null);
    }
  }
});

test('current T2X public launch does not select its required working directory', () => {
  const row = publicRows.find(r => r.slug === 'thief-2-the-metal-age').editions.editions.find(r => r.slug === 't2x-shadows-of-the-metal-age');
  assert.equal(row.installConfig.playbound_installer.exeHint, 'thief2');
  assert.equal(row.installConfig.playbound_installer.launchArgs, undefined);
  const source = fs.readFileSync(path.join(__dirname, 'GameLauncher.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('  static resolveWorkingDirectory(');
  assert.ok(start >= 0);
  const method = source.slice(start, source.indexOf('\n  }', start) + 4);
  const runtime = { path, assaultCubeWorkingDirectory: require('./assaultCubeLaunch').assaultCubeWorkingDirectory,
    xrEngineWorkingDirectory: require('./xrEngineLaunch').xrEngineWorkingDirectory };
  vm.createContext(runtime);
  vm.runInContext(`this.Resolve = class { ${method} };`, runtime);
  const base = path.resolve('synthetic-thief2');
  const actual = runtime.Resolve.resolveWorkingDirectory(path.join(base, 'Thief2.exe'), 'thief-2-the-metal-age');
  assert.equal(actual, base);
  assert.notEqual(actual, path.join(base, 't2x'));
});
