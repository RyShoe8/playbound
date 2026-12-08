// Offline assembly only. Does not fetch credentials, access MongoDB or apply changes.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const names = process.argv.slice(2);
if (!names.length) throw new Error('Provide reviewed wave filenames in dependency order');
const merged = new Map();
for (const name of names) {
  if (!/^cloud-completion-[A-Za-z][A-Za-z0-9.-]*\.json$/.test(name)) throw new Error('Invalid wave filename');
  const wave = JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
  assert.ok(Array.isArray(wave.operations), name);
  for (const op of wave.operations) {
    const key = `${op.kind}:${op.key}`;
    assert.deepEqual(Object.keys(op.expected), Object.keys(op.set), key);
    const previous = merged.get(key);
    if (previous) {
      if (isDeepStrictEqual(op.expected, previous.expected) && isDeepStrictEqual(op.set, previous.set)) continue;
      // A later wave may extend a reviewed earlier result, never replace it blindly.
      assert.deepEqual(op.expected, previous.set, `${key}: dependency guard does not match previous result`);
      merged.set(key, { ...previous, set: op.set });
    } else merged.set(key, op);
  }
}
const operations = [...merged.values()];
for (let i = 0; i < operations.length; i += 50) {
  const batch = i / 50 + 1;
  const file = `cloud-completion-Release${batch}.json`;
  fs.writeFileSync(path.join(__dirname, file), JSON.stringify({
    id: `cloud-save-catalog-completion-20261207-${batch}`,
    operations: operations.slice(i, i + 50),
  }, null, 2) + '\n');
  console.log(`${file}: ${Math.min(50, operations.length - i)} guarded operations`);
}
console.log(`${operations.length} unique targets assembled. Pending wave and database untouched.`);
