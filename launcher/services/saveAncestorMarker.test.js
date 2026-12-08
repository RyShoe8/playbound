const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const locations = require('./saveLocations');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-nested-marker-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const rel of ['game/assets', 'game/win64/deep', 'outside']) fs.mkdirSync(path.join(root, rel), { recursive: true });
  fs.writeFileSync(path.join(root, 'game/assets/packed.pak'), 'synthetic marker');
  const game = path.join(root, 'game');
  const resolve = (exeDir = game, changes = {}) => locations.saveDirFor('fixture-game', {
    platform: 'win32', exeDir, installDir: path.join(root, 'wrong'),
    fixes: { saves: { win32: { path: { directory: { ancestor: '{exeDir}', marker: 'assets/packed.pak', child: 'storage', maxParents: 1, ...changes }, files: ['player/*.player'] }, fallbackPath: '{installDir}', verified: 'synthetic' } } },
  });
  return { root, game, resolve };
}

test('nested ancestor markers identify root and child executables without escaping the bound', t => {
  const { game, resolve } = fixture(t);
  assert.equal(resolve(), path.join(game, 'storage'));
  assert.equal(resolve(path.join(game, 'win64')), path.join(game, 'storage'));
  assert.equal(resolve(path.join(game, 'win64'), { marker: 'assets\\packed.pak' }), path.join(game, 'storage'));
  assert.equal(resolve(path.join(game, 'win64'), { maxParents: 0 }), null);
  assert.equal(resolve(path.join(game, 'win64/deep')), null);
  assert.equal(resolve(path.join(game, 'win64/deep'), { maxParents: 2 }), path.join(game, 'storage'));
  assert.equal(resolve(undefined, { maxParents: 5 }), null);
  assert.equal(fs.existsSync(path.join(game, 'storage')), false);
  fs.writeFileSync(path.join(game, 'marker.cfg'), 'single marker');
  assert.equal(resolve(game, { marker: 'marker.cfg' }), path.join(game, 'storage'));
});

test('nested marker syntax rejects traversal, absolute, empty, dot, null and glob segments', t => {
  const { game, resolve } = fixture(t);
  for (const marker of ['', '.', '..', '/assets/packed.pak', '\\assets\\packed.pak', 'C:/assets/packed.pak', 'C:packed.pak', '//server/share/pak', 'assets//packed.pak', 'assets/./packed.pak', 'assets/../packed.pak', 'assets\\..\\packed.pak', 'assets/packed.pak/', 'assets/pa\0k', 'assets/*.pak', 'assets/?.pak', 'assets/[p]acked.pak', 'assets/{packed,other}.pak', 'assets./packed.pak', 'assets /packed.pak', 'a'.repeat(251)]) {
    assert.equal(resolve(game, { marker }), null, JSON.stringify(marker));
  }
  for (const maxParents of [-1, 5, 1.5, '1']) assert.equal(resolve(game, { maxParents }), null);
  assert.equal(resolve('relative'), null);
});

test('every nested marker directory and final file is checked with lstat', t => {
  const { game, resolve } = fixture(t);
  fs.mkdirSync(path.join(game, 'assets/nested'));
  fs.writeFileSync(path.join(game, 'assets/nested/marker'), 'marker');
  const original = fs.lstatSync;
  const seen = [];
  t.mock.method(fs, 'lstatSync', function(file, ...args) { seen.push(file); return original.call(fs, file, ...args); });
  assert.equal(resolve(game, { marker: 'assets/nested/marker' }), path.join(game, 'storage'));
  const components = ['assets', 'assets/nested', 'assets/nested/marker'].map(rel => path.join(game, rel));
  for (const component of components) assert.ok(seen.includes(component));
  assert.ok(seen.indexOf(components[0]) < seen.indexOf(components[1]));
  assert.ok(seen.indexOf(components[1]) < seen.indexOf(components[2]));
});

test('marker symlinks and wrong component types fail closed without trying a fallback', t => {
  const { root, game, resolve } = fixture(t);
  fs.writeFileSync(path.join(root, 'outside/packed.pak'), 'outside marker');
  fs.symlinkSync(path.join(root, 'outside'), path.join(game, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(resolve(game, { marker: 'linked/packed.pak' }), null);
  assert.equal(resolve(game, { marker: 'linked' }), null);
  assert.equal(resolve(game, { marker: 'assets/packed.pak/child' }), null);
  assert.equal(resolve(game, { marker: 'assets' }), null);
  assert.equal(resolve(game, { marker: 'missing/packed.pak' }), null);
  // Deterministically exercise a final file symlink even on Windows hosts
  // without the file-symlink privilege. No dereference is allowed after lstat.
  const original = fs.lstatSync;
  t.mock.method(fs, 'lstatSync', function(file, ...args) {
    const entry = original.call(fs, file, ...args);
    if (file === path.join(game, 'assets/packed.pak')) return { isFile: () => true, isDirectory: () => false, isSymbolicLink: () => true };
    return entry;
  });
  assert.equal(resolve(), null);
});
