const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../renderer/views/friends.js'), 'utf8');

async function setup(t, searchUsers) {
  const elements = new Map();
  function element() {
    return {
      style: {}, dataset: {}, value: '', textContent: '', children: [], isConnected: true,
      setAttribute() {}, focus() {}, append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
    };
  }
  const get = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const panel = get('add-friends-panel');
  panel.open = true;
  panel.querySelector = () => get('close');
  globalThis.document = { getElementById: get, createElement: element };
  t.after(() => { panel.onclose?.(); delete globalThis.document; });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const context = {
    document: globalThis.document, state: {}, openFriendProfile() {},
    friendDirectory: () => import('../../platform/public/library-owned/friendDirectory.mjs'),
    window: { playbound: { searchUsers, getCatalog: () => new Promise(() => {}) } },
  };
  vm.createContext(context);
  const start = source.indexOf('async function initAddFriendsPanel()');
  const end = source.indexOf('/* Icons matching', start);
  vm.runInContext(source.slice(start, end), context);
  await context.initAddFriendsPanel();
  const [input, message, results] = get('add-friends-form-username').children;
  return {
    message, results,
    type(value) { input.value = value; input.oninput(); },
    async flush() { t.mock.timers.tick(250); await new Promise(setImmediate); },
  };
}

test('friend search works while the unrelated catalog request never completes', async t => {
  let query;
  const h = await setup(t, async q => { query = q; return { users: [] }; });
  h.type('  buddy  ');
  await h.flush();
  assert.equal(query, 'buddy');
  assert.match(h.message.textContent, /No players found/);
});

test('synchronous IPC failure shows an error and enables retry', async t => {
  let calls = 0;
  const h = await setup(t, () => {
    if (++calls === 1) throw Error('Update PlayBound and try again.');
    return { users: [] };
  });
  h.type('buddy');
  await h.flush();
  assert.equal(h.message.textContent, 'Update PlayBound and try again.');
  const [retry] = h.results.children;
  assert.equal(retry.textContent, 'Retry');
  retry.onclick();
  await h.flush();
  assert.equal(calls, 2);
  assert.match(h.message.textContent, /No players found/);
});

test('rapid username edits search once and stale responses cannot replace newer results', async t => {
  const queries = [];
  let finish;
  const h = await setup(t, q => {
    queries.push(q);
    return new Promise(resolve => { finish = resolve; });
  });
  h.type('bud');
  h.type('buddy');
  await h.flush();
  assert.deepEqual(queries, ['buddy']);
  const previous = finish;
  h.type('other');
  await h.flush();
  finish({ users: [] });
  await h.flush();
  previous({ error: 'stale' });
  await h.flush();
  assert.deepEqual(queries, ['buddy', 'other']);
  assert.match(h.message.textContent, /No players found/);
});
