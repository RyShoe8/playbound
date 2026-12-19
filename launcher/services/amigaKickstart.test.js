"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs/promises");
const { crc32, ensureKickstart13, importKickstart, hasKickstart13, syncKickstarts, KNOWN_ROMS } = require("./amigaKickstart");
const { coreOptionsFor } = require("./retroArchLaunchConfig");

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(Buffer.from("123456789")), "cbf43926");
});

test("a file that is not a known Kickstart dump is refused with a reason", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pb-ks-"));
  try {
    const bogus = path.join(dir, "kick.rom");
    await fs.writeFile(bogus, Buffer.alloc(262144, 1));
    const result = await importKickstart(bogus, path.join(dir, "store"));
    assert.equal(result.ok, false);
    assert.match(result.error, /recognise/);
    await fs.writeFile(bogus, Buffer.alloc(1000));
    assert.match((await importKickstart(bogus, path.join(dir, "store"))).error, /256 KB or 512 KB/);
    assert.equal(hasKickstart13(path.join(dir, "store")), false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("a required ROM can be cancelled, retried and reused without prompting again", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-ks-prompt-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const systemDir = path.join(root, "system");
  const storeDir = path.join(root, "store");
  const args = { systemDir, storeDir, title: "Disk game", ask: async () => ({response: 1}) };
  assert.equal(await ensureKickstart13(args), false);
  assert.equal(await ensureKickstart13({...args, ask: async () => ({response:0}), pick: async () => null}), false);
  const sample = path.join(root, "sample.rom");
  await fs.mkdir(systemDir);
  const dest = path.join(systemDir, KNOWN_ROMS.c4f0f55f.file);
  await fs.writeFile(dest, Buffer.alloc(262144));
  // No firmware in tests. Stand in for the known checksums only.
  t.mock.method(require("node:zlib"), "crc32", data => [0, 0xb4113910, 0xc4f0f55f][data[0]]);
  const messages = [];
  const ready = await ensureKickstart13({...args, ask: async spec => {
    messages.push(spec.detail);
    return {response: messages.length <= 3 ? 0 : 1};
  }, pick: async () => {
    await fs.writeFile(sample, Buffer.alloc(messages.length === 2 ? 524288 : 262144, messages.length - 1));
    return sample;
  }});
  assert.equal(ready, true);
  assert.match(messages[1], /recognise/);
  assert.match(messages[2], /version/);
  assert.deepEqual(await fs.readdir(storeDir), [KNOWN_ROMS.c4f0f55f.file]);
  assert.equal((await fs.readFile(dest))[0], 2);
  assert.equal(await ensureKickstart13(args), true);
  await fs.unlink(dest);
  assert.equal(await ensureKickstart13(args), true);
  assert.equal(hasKickstart13(systemDir), true);
});

test("PUAE uses AROS without a Kickstart and the real ROM once one is synced in", async t => {
  t.mock.method(require("node:zlib"), "crc32", () => 0xc4f0f55f);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pb-ks-"));
  try {
    const store = path.join(dir, "store");
    const system = path.join(dir, "system");
    assert.deepEqual(coreOptionsFor("puae", system), { puae_kickstart: "aros" });
    // A stored ROM (contents irrelevant here) is copied across and switches PUAE to it.
    await fs.mkdir(store, { recursive: true });
    await fs.writeFile(path.join(store, KNOWN_ROMS.c4f0f55f.file), Buffer.alloc(262144));
    assert.equal(await syncKickstarts(store, system), 1);
    assert.equal(await syncKickstarts(store, system), 0);
    assert.deepEqual(coreOptionsFor("puae", system), { puae_kickstart: "auto" });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
