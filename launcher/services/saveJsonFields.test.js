const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MAX_JSON_BYTES, validateJsonFieldRule, projectJsonFields, mergeJsonFields } = require('./saveJsonFields');
const wave = require('../../platform/scripts/catalog-waves/cloud-completion-F2.deferred.json');
const filter = wave.operations[0].set['launcherInstall.fixes'].saves.win32.path;
const shippedRule = filter.jsonFields[0];
const rule = { file: 'config.json', fields: [
  { path: ['Campaigns', 'Easy', 'Training', 'Complete'], type: 'boolean' },
  { path: ['Campaigns', 'Easy', 'Training', 'Rating'], type: 'number' },
] };
const config = (complete = true, rating = 3) => JSON.stringify({ Campaigns: { Easy: { Training: { Complete: complete, Rating: rating } } } });

test('projection exports only exact scalar leaves, excluding credentials even inside a selected level', () => {
  const source = JSON.parse(config(false, 0));
  source['Telnet Password'] = 'secret';
  source.Campaigns.Easy.Selection = 'private preference';
  source.Campaigns.Easy.Training.Token = 'nested secret';
  source.Campaigns.Easy.Unknown = { Complete: true, Rating: 9 };
  const projected = projectJsonFields(JSON.stringify(source), rule);
  assert.deepEqual(JSON.parse(projected), JSON.parse(config(false, 0)));
  assert.doesNotMatch(projected, /secret|Token|Unknown|Selection/);
});

test('merge preserves unselected destination bytes, BOM, escaped keys, credentials and numeric IDs', () => {
  const destination = '\ufeff{\r\n "id":900719925474099312345,"future":1e400,"token":"destination-secret",' +
    '"Campaigns":{"Easy":{"Training":{"Complete":false,"Ra\\u0074ing":0.00,"volume":0.7500},"Selection":"keep"}}\r\n}';
  const merged = mergeJsonFields(destination, projectJsonFields(config(), rule), rule);
  const expected = destination.replace('"Complete":false', '"Complete":true').replace('"Ra\\u0074ing":0.00', '"Ra\\u0074ing":3');
  assert.equal(merged, expected);
});

test('missing destination and missing ancestor branches create only projected fields', () => {
  const incoming = projectJsonFields(config(), rule);
  assert.deepEqual(JSON.parse(mergeJsonFields(null, incoming, rule)), JSON.parse(config()));
  const dest = '{"Campaigns":{},"token":"keep"}';
  const actual = JSON.parse(mergeJsonFields(dest, incoming, rule));
  assert.equal(actual.token, 'keep');
  assert.deepEqual(actual.Campaigns, JSON.parse(config()).Campaigns);
});

test('absent incoming fields preserve destination progress; explicit false/zero restores resets', () => {
  const partial = '{"Campaigns":{"Easy":{"Training":{"Complete":false}}}}';
  const actual = JSON.parse(mergeJsonFields(config(true, 5), partial, rule));
  assert.deepEqual(actual.Campaigns.Easy.Training, { Complete: false, Rating: 5 });
  assert.deepEqual(JSON.parse(mergeJsonFields(config(), config(false, 0), rule)), JSON.parse(config(false, 0)));
});

test('synthetic safety projection reverses progress without restoring old credentials or preferences', () => {
  const before = JSON.stringify({ ...JSON.parse(config(false, 2)), token: 'original', volume: 0.5 });
  const safety = projectJsonFields(before, rule);
  const restored = mergeJsonFields(before, config(true, 4), rule);
  const changed = restored.replace('"original"', '"rotated"').replace('0.5', '0.25');
  const undone = JSON.parse(mergeJsonFields(changed, safety, rule));
  assert.deepEqual(undone.Campaigns, JSON.parse(config(false, 2)).Campaigns);
  assert.equal(undone.token, 'rotated');
  assert.equal(undone.volume, 0.25);
  assert.doesNotMatch(safety, /token|original|volume/);
});

test('malformed, duplicate, escaped-duplicate and prototype keys fail without leaking data', () => {
  const bad = ['{"secret":"do-not-echo",}', '{"a":1,"a":2}', '{"a":1,"\\u0061":2}',
    '{"__proto__":{}}', '{"constructor":0}', '{"x":{"prototype":0}}', '[]', 'null', '{} trailing',
    '{"a":[1,]}', '{"a":01}', '{"a":"\\q"}', '{"a":true false}', '{"a":NaN}'];
  for (const text of bad) {
    assert.throws(() => projectJsonFields(text, rule), /Invalid|no allowlisted/);
    assert.throws(() => mergeJsonFields(text, config(), rule), /Invalid|no allowlisted/);
    try { projectJsonFields(text, rule); } catch (error) { assert.doesNotMatch(error.message, /do-not-echo/); }
  }
  assert.equal({}.polluted, undefined);
});

test('selected fields reject containers, wrong types and unsafe numbers; unselected fields never become a payload', () => {
  for (const text of [config('true', 3), config(true, '3'), config(true, null),
    config({ token: 'secret' }, 3), config(true, []), config(true, 9007199254740992),
    config().replace('"Rating":3', '"Rating":1e400')]) {
    assert.throws(() => projectJsonFields(text, rule), /Invalid/);
  }
  assert.throws(() => projectJsonFields('{"token":"secret"}', rule), /no allowlisted/);
  assert.throws(() => mergeJsonFields(config(), '{"token":"secret"}', rule), /Invalid/);
  assert.throws(() => mergeJsonFields(config(), config().replace(/}$/, ',"token":"secret"}'), rule), /Invalid/);
});

test('incompatible live ancestors fail instead of clobbering unrelated destination data', () => {
  for (const destination of ['{"Campaigns":null}', '{"Campaigns":[]}', '{"Campaigns":{"Easy":"keep"}}', config('bad', 2)]) {
    assert.throws(() => mergeJsonFields(destination, config(), rule), /Invalid/);
  }
  assert.throws(() => mergeJsonFields(undefined, config(), rule), /Invalid/);
});

test('rules reject ambiguous paths, overlaps, wildcards, file escapes and unbounded subtree types', () => {
  for (const file of ['../config.json', '/config.json', 'C:/config.json', 'a\\b.json', '*.json', 'a//b']) {
    assert.throws(() => validateJsonFieldRule({ ...rule, file }), /Invalid/);
  }
  for (const path of [[], ['Campaigns', '*'], ['constructor'], ['a\0b']]) {
    assert.throws(() => validateJsonFieldRule({ ...rule, fields: [{ path, type: 'boolean' }] }), /Invalid/);
  }
  assert.throws(() => validateJsonFieldRule({ ...rule, fields: [...rule.fields, rule.fields[0]] }), /Invalid/);
  for (const fields of [[{ path: ['a'], type: 'boolean' }, { path: ['a', 'b'], type: 'number' }],
    [{ path: ['a', 'b'], type: 'number' }, { path: ['a'], type: 'boolean' }],
    [{ path: ['a'], type: 'object' }]]) assert.throws(() => validateJsonFieldRule({ ...rule, fields }), /Invalid/);
});

test('bounded UTF-8 parsing rejects malformed encoding, excessive input/depth/nodes and oversized output', () => {
  assert.throws(() => projectJsonFields(Buffer.from([0xc3, 0x28]), rule), /Invalid/);
  assert.throws(() => projectJsonFields(' '.repeat(MAX_JSON_BYTES + 1), rule), /Invalid/);
  assert.throws(() => projectJsonFields('{"a":'.repeat(66) + '1' + '}'.repeat(66), rule), /Invalid/);
  assert.throws(() => projectJsonFields('{"a":[' + '0,'.repeat(100000) + '0]}', rule), /Invalid/);
  const huge = '{"padding":"' + 'x'.repeat(MAX_JSON_BYTES - 20) + '"}';
  assert.throws(() => mergeJsonFields(huge, config(), rule), /Invalid/);
  assert.deepEqual(JSON.parse(projectJsonFields(Buffer.from('\ufeff' + config()), rule)), JSON.parse(config()));
});

test('string leaf support remains bounded and cannot export nested objects', () => {
  const strings = { file: 'save.json', fields: [{ path: ['chapter'], type: 'string' }] };
  assert.equal(JSON.parse(projectJsonFields('{"chapter":"A\\nB","password":"secret"}', strings)).chapter, 'A\nB');
  assert.throws(() => projectJsonFields(JSON.stringify({ chapter: 'x'.repeat(4097) }), strings), /Invalid/);
});

test('all 74 shipped BombSquad scalar mappings round-trip while sibling secrets remain local', () => {
  assert.equal(shippedRule.fields.length, 74);
  const source = { token: 'source-secret', Campaigns: {} };
  for (const { path, type } of shippedRule.fields) {
    let obj = source;
    for (const key of path.slice(0, -1)) obj = obj[key] ||= {};
    obj[path.at(-1)] = type === 'boolean' ? true : 4.5;
    obj['Telnet Password'] = 'nested-secret';
  }
  const projected = projectJsonFields(JSON.stringify(source), shippedRule);
  assert.doesNotMatch(projected, /secret|Password|token/);
  const dest = { ...source, token: 'destination-secret', setting: 'keep' };
  const merged = JSON.parse(mergeJsonFields(JSON.stringify(dest), projected, shippedRule));
  assert.equal(merged.token, 'destination-secret');
  assert.equal(merged.setting, 'keep');
  assert.deepEqual(JSON.parse(projectJsonFields(JSON.stringify(merged), shippedRule)), JSON.parse(projected));
  assert.equal(filter.directory.requires, 'json-fields');
  assert.deepEqual(filter.files, ['config.json']);
});
