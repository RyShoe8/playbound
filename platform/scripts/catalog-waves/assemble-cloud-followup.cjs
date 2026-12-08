'use strict';
// Offline only: each follow-up must preserve the exact previously applied fixes.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
const previous = new Map();
for (const letter of ['A', 'B', 'C', 'D', 'E']) {
  for (const op of read(`cloud-testing-ready-TR-${letter}.json`).operations) previous.set(`${op.kind}:${op.key}`, op.set);
}
const operations = [], seen = new Set();
for (const name of process.argv.slice(2)) {
  assert.match(name, /^cloud-followup-[A-Za-z][A-Za-z0-9.-]*\.json$/);
  assert.notEqual(name, 'cloud-followup-Release.json');
  for (const op of read(name).operations) {
    const identity = `${op.kind}:${op.key}`;
    assert.ok(previous.has(identity), `Not in applied Testing/Ready scope: ${identity}`);
    assert.ok(!seen.has(identity), `Duplicate target: ${identity}`);
    seen.add(identity);
    assert.deepEqual(op.expected, previous.get(identity), `Stale expected policy: ${identity}`);
    const field = op.kind === 'game' ? 'launcherInstall.fixes' : 'installConfig.playbound_installer.fixes';
    assert.deepEqual(Object.keys(op.set), [field]);
    assert.deepEqual(Object.keys(op.expected), [field]);
    const before = { ...op.expected[field] }, after = { ...op.set[field] };
    delete before.saves; delete after.saves;
    assert.deepEqual(after, before, `Unrelated launch fixes changed: ${identity}`);
    assert.notDeepEqual(op.set, op.expected, `No-op: ${identity}`);
    operations.push(op);
  }
}
assert.ok(operations.length > 0 && operations.length <= 50);
fs.writeFileSync(path.join(__dirname, 'cloud-followup-Release.json'), JSON.stringify({
  id: 'cloud-testing-ready-followup-20261207', operations,
}, null, 2) + '\n');
console.log(`${operations.length} guarded save-only updates assembled; pending wave and database untouched.`);
