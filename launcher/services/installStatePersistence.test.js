const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'main/core.js'), 'utf8');
const start = source.indexOf('function saveState(');
const body = source.slice(start, source.indexOf('\n}', start) + 2);

for (const failure of ['write', 'flush', 'rename', 'none']) test(`installed state remains complete after ${failure} failure`, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-state-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'installed.json');
  const before = { __mods__: { mod: { version: '2', rollback: { fromVersion: '1' } } }, game: { version: '3' } };
  const after = { __mods__: { mod: { version: '1' } }, game: before.game };
  fs.writeFileSync(file, JSON.stringify(before));
  const localFs = Object.create(fs);
  if (failure === 'write') localFs.writeFileSync = (fd) => { fs.writeSync(fd, '{partial'); throw new Error('disk full'); };
  if (failure === 'flush') localFs.fsyncSync = () => { throw new Error('flush failed'); };
  if (failure === 'rename') localFs.renameSync = () => { throw new Error('locked state file'); };
  const context = vm.createContext({ fs: localFs, path, crypto, STATE_FILE: file });
  vm.runInContext(body, context);
  if (failure === 'none') context.saveState(after);
  else assert.throws(() => context.saveState(after));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), failure === 'none' ? after : before);
  assert.deepEqual(fs.readdirSync(root), ['installed.json']);
});
