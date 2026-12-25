"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { isClickteamInstaller, extractClickteamInstaller } = require("./clickteamInstaller");

const SIGNATURE = Buffer.from("777767542948", "hex");

function block(id, data) {
  const header = Buffer.alloc(8);
  header.writeUInt16LE(id, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data]);
}

function zlibBlock(data) {
  const size = Buffer.alloc(5);
  size.writeUInt32LE(data.length, 0);
  size[4] = 1;
  return Buffer.concat([size, zlib.deflateSync(data)]);
}

/** A minimal installer in either record layout, with the wizard's own uninstaller entry first. */
function installer(files, { old = false } = {}) {
  const field = old ? 24 : 20;
  const nameAt = old ? 64 : 56;
  const records = [Buffer.from([12, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0])];
  const packed = [];
  let offset = 0;
  for (const [name, text, method = 1] of files) {
    const data = Buffer.from(text);
    const body = Buffer.concat([Buffer.from([method]), method === 1 ? zlib.deflateSync(data) : data]);
    const record = Buffer.alloc(nameAt + name.length + 1);
    record.writeUInt16LE(record.length, 0);
    record.writeUInt32LE(0x01c72cf5, nameAt - 4);
    record.writeUInt32LE(data.length, field);
    record.writeUInt32LE(offset, field + 4);
    record.writeUInt32LE(body.length, field + 8);
    record.write(name, nameAt, "latin1");
    records.push(record);
    packed.push(body);
    offset += body.length;
  }
  const count = Buffer.alloc(4);
  count.writeUInt32LE(records.length, 0);
  return Buffer.concat([
    Buffer.from("MZ stub program"), SIGNATURE,
    block(0x1435, Buffer.from("wizard text")),
    block(0x143a, zlibBlock(Buffer.concat([count, ...records]))),
    block(0x7f7f, Buffer.concat([Buffer.alloc(4), ...packed])),
  ]);
}

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clickteam-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

for (const old of [false, true]) {
  test(`unpacks ${old ? "older" : "newer"} installers without running them`, async (t) => {
    const dir = sandbox(t);
    const file = path.join(dir, "mod.exe");
    fs.writeFileSync(file, installer([
      ["Mods\\Example\\Levels\\one.pak", "level data"],
      ["Mods\\Example\\ModDesc.txt", "stored", 0],
      ["Mods\\Example\\empty.dds", "", 2],
    ], { old }));
    assert.equal(await isClickteamInstaller(file), true);
    const target = path.join(dir, "game");
    fs.mkdirSync(path.join(target, "Mods", "Example"), { recursive: true });
    fs.writeFileSync(path.join(target, "Mods", "Example", "ModDesc.txt"), "previous version");
    await extractClickteamInstaller(file, target);
    const read = (name) => fs.readFileSync(path.join(target, "Mods", "Example", name), "utf8");
    assert.equal(read("Levels/one.pak"), "level data");
    assert.equal(read("ModDesc.txt"), "stored");
    assert.equal(read("empty.dds"), "");
    assert.deepEqual(fs.readdirSync(target), ["Mods"], "scratch folders are removed");
  });
}

test("refuses names that leave the target folder", async (t) => {
  const dir = sandbox(t);
  for (const name of ["..\\..\\evil.dll", "C:\\Windows\\evil.dll", "\\\\server\\evil.dll"]) {
    const file = path.join(dir, "bad.exe");
    fs.writeFileSync(file, installer([[name, "x"]]));
    await assert.rejects(extractClickteamInstaller(file, path.join(dir, "game")), /unsafe path/);
  }
  assert.equal(fs.existsSync(path.join(dir, "evil.dll")), false);
});

test("reports a cut-off download and ignores other programs", async (t) => {
  const dir = sandbox(t);
  const whole = installer([["Mods\\a.txt", "some text"]]);
  const cut = path.join(dir, "cut.exe");
  fs.writeFileSync(cut, whole.subarray(0, whole.length - 5));
  await assert.rejects(extractClickteamInstaller(cut, path.join(dir, "game")), /damaged|incomplete/);
  const other = path.join(dir, "other.exe");
  fs.writeFileSync(other, "MZ some other program");
  assert.equal(await isClickteamInstaller(other), false);
});
