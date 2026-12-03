import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateModdbResolution } from './moddbResolve.js';
const page = 'https://www.moddb.com/mods/wreckage/downloads/wreckage-standalone-version';
const file = { url: 'https://cdn.dbolical.com/game.zip?e=123', filename: 'game.zip', sizeBytes: 123, md5: 'a'.repeat(32) };
test('accepts exact package metadata', () => assert.doesNotThrow(() => validateModdbResolution(page, file, 'game.zip')));
test('never overwrites an older release with another filename', () => assert.throws(() => validateModdbResolution(page, file, 'old.zip'), /new release separately/));
test('rejects expired CDN URLs as permanent sources', () => assert.throws(() => validateModdbResolution(file.url), /Invalid ModDB file page/));
test('rejects unrelated hosts, paths and incomplete metadata', () => {
  for (const change of [{url:'https://moddb.com.evil.test/game.zip'}, {filename:'../game.zip'}, {sizeBytes:0}, {md5:''}]) {
    assert.throws(() => validateModdbResolution(page, {...file,...change}));
  }
});
