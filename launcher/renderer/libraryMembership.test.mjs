import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMembership, isInLibrary } from './libraryMembership.js';

test('installed games, account entries and saved editions all count as in library', () => {
  const m = buildMembership(
    [{ slug: 'local', installedEditions: [{ editionSlug: 'local-hd' }] }],
    { entries: [{ gameSlug: 'cloud' }], savedEditionsByGame: { other: ['other-mp'] } }
  );
  assert.equal(isInLibrary(m, 'local'), true);
  assert.equal(isInLibrary(m, 'local', 'local-hd'), true);
  assert.equal(isInLibrary(m, 'local', 'local-vr'), false);
  assert.equal(isInLibrary(m, 'cloud'), true);
  assert.equal(isInLibrary(m, 'other', 'other-mp'), true);
  assert.equal(isInLibrary(m, 'other'), false);
  assert.equal(isInLibrary(m, 'missing'), false);
});

test('missing data is an empty library', () => {
  const m = buildMembership(null, null);
  assert.equal(isInLibrary(m, 'a'), false);
});
