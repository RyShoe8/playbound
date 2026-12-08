'use strict';
// Offline assembly: only the authenticated Testing/Ready inventory is eligible.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
const inventory = read('cloud-testing-ready-inventory.json');
const games = new Set(inventory.games.map(game => game.slug));
const editions = new Set(inventory.editions.map(edition => `${edition.gameSlug}/${edition.slug}`));
const seen = new Set();
const operations = [];
for (const name of process.argv.slice(2)) {
  assert.match(name, /^cloud-testing-ready-[A-Za-z][A-Za-z0-9.-]*\.json$/);
  for (const operation of read(name).operations) {
    const {kind, key, expected, set} = operation;
    assert.ok(kind === 'game' || kind === 'edition', key);
    assert.ok((kind === 'game' ? games : editions).has(key), `Outside reviewed scope: ${key}`);
    assert.ok(!seen.has(`${kind}:${key}`), `Duplicate target: ${key}`);
    seen.add(`${kind}:${key}`);
    const field = kind === 'game' ? 'launcherInstall.fixes' : 'installConfig.playbound_installer.fixes';
    assert.deepEqual(Object.keys(expected), [field], key);
    assert.deepEqual(Object.keys(set), [field], key);
    const before = {...expected[field]};
    const after = {...set[field]};
    delete before.saves;
    delete after.saves;
    assert.deepEqual(after, before, `Unrelated launch fixes changed: ${key}`);
    operations.push(operation);
  }
}
assert.ok(operations.length, 'No reviewed operations supplied');
// These records have no managed installer. Do not manufacture one by writing
// a nested fixes object into an absent launcherInstall document.
const outsideNative = new Set([
  'castlevania-simons-destiny', 'battle-drones', 'bigboard',
  'property-rush', 'zeldamon', 'no-one-lives-forever-browser',
]);
for (const slug of games) {
  assert.ok(seen.has(`game:${slug}`) || outsideNative.has(slug), `Unreviewed game: ${slug}`);
}
for (const key of editions) assert.ok(seen.has(`edition:${key}`), `Unreviewed edition: ${key}`);
for (const slug of outsideNative) assert.ok(!seen.has(`game:${slug}`), `No managed installer: ${slug}`);
for (let offset = 0; offset < operations.length; offset += 50) {
  const batch = offset / 50 + 1;
  const file = `cloud-testing-ready-Release${batch}.json`;
  const wave = {id: `cloud-testing-ready-20261207-${batch}`, operations: operations.slice(offset, offset + 50)};
  fs.writeFileSync(path.join(__dirname, file), JSON.stringify(wave, null, 2) + '\n');
  console.log(`${file}: ${wave.operations.length} exact save-policy targets`);
}
console.log('Pending wave and database untouched.');
