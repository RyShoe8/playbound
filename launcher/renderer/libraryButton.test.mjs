import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindLibraryButton, librarySavedState } from './libraryButton.js';

function fakeButton() {
  const events = {};
  return {
    textContent: '', title: '', disabled: false, attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(name, cb) { events[name] = cb; },
    click: () => events.click({ stopPropagation() {} }),
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('saved state reads game entries and saved editions', () => {
  const lib = { entries: [{ gameSlug: 'a', installed: false }, { gameSlug: 'b', installed: true }], savedEditionsByGame: { c: ['c-hd'] } };
  assert.deepEqual(librarySavedState(lib, 'a'), { saved: true, locked: false });
  assert.deepEqual(librarySavedState(lib, 'b'), { saved: true, locked: true });
  assert.deepEqual(librarySavedState(lib, 'z'), { saved: false, locked: false });
  assert.deepEqual(librarySavedState(lib, 'c', 'c-hd'), { saved: true, locked: false });
  assert.deepEqual(librarySavedState(lib, 'c', 'c-other'), { saved: false, locked: false });
  assert.deepEqual(librarySavedState(null, 'a'), { saved: false, locked: false });
});

test('signed out asks to sign in instead of saving', async () => {
  const button = fakeButton();
  let signedIn = 0;
  let saves = 0;
  bindLibraryButton(button, { slug: 'a', connected: false, bridge: { signIn: () => signedIn++, setLibrarySaved: () => saves++ } });
  assert.match(button.textContent, /Sign in/);
  await button.click();
  assert.equal(signedIn, 1);
  assert.equal(saves, 0);
});

test('adds then removes, invalidating the cached library', async () => {
  const button = fakeButton();
  const calls = [];
  let invalidated = 0;
  bindLibraryButton(button, {
    slug: 'a', editionSlug: 'a-hd', name: 'A HD', connected: true,
    bridge: { setLibrarySaved: async (p) => { calls.push(p); return { ok: true }; } },
    loadCloudLibrary: async () => ({ entries: [], savedEditionsByGame: {} }),
    invalidate: () => invalidated++,
  });
  await tick();
  assert.equal(button.textContent, 'Add to Library');
  await button.click();
  assert.deepEqual(calls[0], { slug: 'a', editionSlug: 'a-hd', saved: true });
  assert.equal(button.textContent, '✓ In Library');
  assert.equal(button.attrs['aria-pressed'], 'true');
  await button.click();
  assert.deepEqual(calls[1], { slug: 'a', editionSlug: 'a-hd', saved: false });
  assert.equal(button.textContent, 'Add to Library');
  assert.equal(invalidated, 2);
});

test('a failed save rolls back and reports the error', async () => {
  const button = fakeButton();
  const reports = [];
  bindLibraryButton(button, {
    slug: 'a', connected: true,
    bridge: { setLibrarySaved: async () => ({ ok: false, error: 'nope' }) },
    report: (...r) => reports.push(r),
  });
  await button.click();
  assert.equal(button.textContent, 'Add to Library');
  assert.deepEqual(reports.at(-1), ['nope', true]);
});

test('a game installed on another device cannot be removed here', async () => {
  const button = fakeButton();
  let saves = 0;
  bindLibraryButton(button, {
    slug: 'b', connected: true,
    bridge: { setLibrarySaved: async () => { saves++; return { ok: true }; } },
    loadCloudLibrary: async () => ({ entries: [{ gameSlug: 'b', installed: true }] }),
  });
  await tick();
  assert.equal(button.textContent, '✓ In Library');
  assert.equal(button.disabled, true);
  await button.click();
  assert.equal(saves, 0);
});
