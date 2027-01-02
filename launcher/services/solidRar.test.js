"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { crc32 } = require("node:zlib");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { isSolidRar, extract } = require("./solidRar");
const { relativeName, checkTarget } = require("./rarWorker");

function sandbox(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pb-rar-"));
  t.after(() => fs.rmSync(folder, { recursive:true, force:true }));
  return folder;
}

// Minimal classic RAR with a solid main header and two stored entries.
// No packaged game files or external archiver required.
function archive(second) {
  function header(type, flags, payload) {
    const h = Buffer.alloc(7 + payload.length);
    h[2] = type;
    h.writeUInt16LE(flags, 3);
    h.writeUInt16LE(h.length, 5);
    payload.copy(h, 7);
    h.writeUInt16LE(crc32(h.subarray(2)) & 65535);
    return h;
  }
  function file(name) {
    const contents = Buffer.from("level data");
    const info = Buffer.alloc(25 + name.length);
    info.writeUInt32LE(contents.length);
    info.writeUInt32LE(contents.length, 4);
    info[8] = 2;
    info.writeUInt32LE(crc32(contents), 9);
    info[17] = 20;
    info[18] = 0x30;
    info.writeUInt16LE(name.length, 19);
    info.writeUInt32LE(32, 21);
    info.write(name, 25);
    return [header(0x74, 0x8000, info), contents];
  }
  return Buffer.concat([Buffer.from("526172211a0700","hex"), header(0x73,8,Buffer.alloc(6)),
    ...file("Mod\\map1.txt"), ...file(second),header(0x7b,0,Buffer.alloc(0))]);
}

test("unpacks a classic solid archive without modifying nearby settings", async t => {
  const dir = sandbox(t);
  const input = path.join(dir,"mod.rar");
  fs.writeFileSync(input, archive("Mod\\map2.txt"));
  fs.writeFileSync(path.join(dir, "user.ini"), "volume=1");
  assert.equal(await isSolidRar(input), true);
  await extract(input,dir);
  for (const f of ["map1.txt","map2.txt"]) assert.equal(fs.readFileSync(path.join(dir,"Mod",f),"utf8"),"level data");
  assert.equal(fs.readFileSync(path.join(dir,"user.ini"),"utf8"),"volume=1");
  fs.writeFileSync(input, Buffer.from("526172211a0701000000000000","hex"));
  assert.equal(await isSolidRar(input), false);
});

test("rejects duplicate names and damaged archives before publishing files", async t => {
  const dir = sandbox(t);
  const input = path.join(dir,"mod.rar");
  const damaged = archive("Mod\\another.txt");
  damaged[damaged.length - 9] ^= 1;
  for (const bytes of [archive("mod\\MAP1.txt"), damaged]) {
    fs.writeFileSync(input, bytes);
    await assert.rejects(extract(input,dir));
    assert.deepEqual(fs.readdirSync(dir), ["mod.rar"]);
  }
});

test("rejects unsafe members and windows aliases, including an existing directory link", t => {
  for (const f of ["../file","/a","a/../b","d:\\temp", "AUX", "test:name", "a./file","foo//bar","com1.txt"]) {
    assert.throws(() => relativeName(f));
  }
  const dir = sandbox(t);
  fs.symlinkSync(os.tmpdir(), path.join(dir, "link"), "junction");
  assert.throws(() => checkTarget(dir, path.join("link","file"),false));
});
