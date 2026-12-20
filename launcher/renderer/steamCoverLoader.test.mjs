import { test } from "node:test";
import assert from "node:assert/strict";
import { createSteamCoverLoader } from "./steamCoverLoader.mjs";

function fixture(t, read, options) {
  let notify;
  globalThis.IntersectionObserver = class {
    constructor(callback) { notify = callback; }
    observe() {}
    disconnect() {}
    unobserve() {}
  };
  t.after(() => delete globalThis.IntersectionObserver);
  const loader = createSteamCoverLoader(read, options);
  const show = (...images) => notify(images.map(target => ({target, isIntersecting:true})));
  return { loader, show };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test("only visible covers read disk, sharing pending reads and releasing corrupt images", async t => {
  let reads = 0, misses = 0;
  const { loader, show } = fixture(t, async () => { reads++; return new Uint8Array([1]); });
  const a = {isConnected:true}, b = {isConnected:true};
  for (const img of [a, b]) loader.observe(img, "620", () => misses++);
  assert.equal(reads, 0);
  show(a,b);
  await tick();
  assert.equal(reads, 1);
  assert.match(a.src, /^blob:/);
  a.onload();
  b.onerror();
  assert.equal(misses, 1);
  assert.equal(a.onload, null);
  assert.equal(b.onerror, null);
});

test("filter changes discard obsolete reads and queued work", async t => {
  let resolveRead, reads = 0, misses = 0;
  const { loader, show } = fixture(t, () => {
    reads++;
    return new Promise(resolve => { resolveRead = resolve; });
  }, {concurrency:1});
  const items = [{isConnected:true},{isConnected:true}];
  items.forEach((img, i) => loader.observe(img, String(i+1), () => misses++));
  show(...items);
  await tick();
  loader.reset();
  resolveRead(null);
  await tick();
  assert.equal(reads, 1);
  assert.equal(misses, 0);
});

test("a stalled local read falls back to the network once", async t => {
  const { loader, show } = fixture(t, () => new Promise(() => {}), {timeout:5});
  const img = {isConnected:true};
  await new Promise(resolve => {
    loader.observe(img, "620", resolve);
    show(img);
  });
  assert.equal(img.src, undefined);
});
