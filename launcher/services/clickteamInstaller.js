"use strict";

/**
 * Unpack a Clickteam "Install Creator" setup program without running it.
 *
 * A lot of 2000s game mods were published only as one of these. The wizard has
 * no reliable silent switch and asks the player for the game folder, and
 * 7-Zip cannot open it, so the files are read straight out of the program.
 * Nothing in the download is ever executed.
 *
 * Layout: a signature after the normal program, then blocks of
 * `u16 id, u16 flags, u32 size, data`. Block 0x143a is the compressed file
 * list; block 0x7f7f holds the files, each with a leading method byte
 * (0 stored, 1 zlib, 2 bzip2).
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const zlib = require("node:zlib");
const { spawn } = require("node:child_process");

const SIGNATURE = Buffer.from("777767542948", "hex");
const BLOCK_FILE_LIST = 0x143a;
const BLOCK_FILE_DATA = 0x7f7f;
/** The signature sits right after the small setup stub; never scan a whole 400 MB file for it. */
const SIGNATURE_SCAN_BYTES = 4 * 1024 * 1024;
const MAX_LIST_BYTES = 64 * 1024 * 1024;
const STORED = 0;
const ZLIB = 1;
const BZIP2 = 2;

async function readAt(handle, position, length) {
  const buffer = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const { bytesRead } = await handle.read(buffer, done, length - done, position + done);
    if (!bytesRead) throw new Error("The mod installer is incomplete. Try the download again.");
    done += bytesRead;
  }
  return buffer;
}

async function findBlocks(handle, fileSize) {
  const head = await readAt(handle, 0, Math.min(fileSize, SIGNATURE_SCAN_BYTES));
  const at = head.indexOf(SIGNATURE);
  if (head.toString("latin1", 0, 2) !== "MZ" || at < 0) return null;
  const blocks = new Map();
  let position = at + SIGNATURE.length;
  while (position + 8 <= fileSize) {
    const header = await readAt(handle, position, 8);
    const id = header.readUInt16LE(0);
    const size = header.readUInt32LE(4);
    blocks.set(id, { start: position + 8, size });
    if (id === BLOCK_FILE_DATA) break;
    position += 8 + size;
  }
  return blocks.has(BLOCK_FILE_LIST) && blocks.has(BLOCK_FILE_DATA) ? blocks : null;
}

/** True when `file` is a Clickteam setup program this module can unpack. */
async function isClickteamInstaller(file) {
  let handle;
  try {
    handle = await fsp.open(file, "r");
    return Boolean(await findBlocks(handle, (await handle.stat()).size));
  } catch {
    return false;
  } finally {
    await handle?.close();
  }
}

/** A name from the file list as path segments, or an error when it could leave the target folder. */
function safeSegments(name) {
  const segments = String(name).split(/[\\/]/).filter(Boolean);
  const unsafe = !segments.length || /^[\\/]/.test(name) ||
    segments.some((part) => part === "." || part === ".." || /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part));
  if (unsafe) throw new Error(`The mod installer contains an unsafe path: ${JSON.stringify(name)}`);
  return segments;
}

/** Where a file record keeps its fields, in the two generations of the maker. */
const NEWER_LAYOUT = { size: 20, offset: 24, packedSize: 28, name: 56 };
const OLDER_LAYOUT = { size: 24, offset: 28, packedSize: 32, name: 64 };

/**
 * The name follows a Windows file time, whose top byte is 1 for any date from
 * 1829 to 2057. In the newer layout that same byte is already part of the name.
 */
function layoutOf(record) {
  return record.length > OLDER_LAYOUT.name && record[OLDER_LAYOUT.name - 1] === 1 ? OLDER_LAYOUT : NEWER_LAYOUT;
}

function readFileRecords(records, dataSize) {
  return records.map((record) => {
    const layout = layoutOf(record);
    if (record.length <= layout.name) throw new Error("The mod installer's file list is damaged.");
    const end = record.indexOf(0, layout.name);
    const file = {
      segments: safeSegments(record.toString("latin1", layout.name, end < 0 ? record.length : end)),
      size: record.readUInt32LE(layout.size),
      offset: record.readUInt32LE(layout.offset),
      packedSize: record.readUInt32LE(layout.packedSize),
    };
    if (file.offset + file.packedSize > dataSize) throw new Error("The mod installer's file list is damaged.");
    return file;
  });
}

function parseFileList(list, dataSize = Infinity) {
  const count = list.readUInt32LE(0);
  const records = [];
  let offset = 4;
  for (let i = 0; i < count; i += 1) {
    const size = offset + 2 <= list.length ? list.readUInt16LE(offset) : 0;
    if (size < 8 || offset + size > list.length) throw new Error("The mod installer's file list is damaged.");
    const record = list.subarray(offset, offset + size);
    offset += size;
    // Other types are the wizard's own uninstaller and shortcuts.
    if (record.readUInt32LE(4) === 0) records.push(record);
  }
  if (!records.length) throw new Error("The mod installer does not contain any files.");
  return readFileRecords(records, dataSize);
}

function runSevenZip(binary, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (chunk) => (err += chunk));
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`Could not unpack the mod installer (${err.trim() || code}).`)));
  });
}

/** Node has no bzip2, so those payloads go through the bundled 7-Zip in one run. */
async function unpackBzip2(items, scratch, sevenZip) {
  if (!items.length) return;
  if (!sevenZip) throw new Error("The bundled 7-Zip helper is missing. Reinstall PlayBound.");
  const out = path.join(scratch, "out");
  await runSevenZip(sevenZip, ["x", path.join(scratch, "in", "*.bz2"), `-o${out}`, "-y", "-bso0", "-bsp0"]);
  for (const item of items) {
    const unpacked = path.join(out, item.id);
    const { size } = await fsp.stat(unpacked);
    if (size !== item.file.size) throw new Error(`The mod installer is damaged at ${item.file.segments.join("/")}.`);
    await fsp.rm(item.target, { force: true });
    await fsp.rename(unpacked, item.target);
  }
}

/**
 * Write every file in the installer below `destDir`, replacing files of the
 * same name. `onPercent` hears 0 to 100.
 */
async function extractClickteamInstaller(file, destDir, { sevenZip, onPercent } = {}) {
  const handle = await fsp.open(file, "r");
  let scratch;
  try {
    const fileSize = (await handle.stat()).size;
    const blocks = await findBlocks(handle, fileSize);
    if (!blocks) throw new Error("This is not a Clickteam installer.");

    const listBlock = blocks.get(BLOCK_FILE_LIST);
    if (listBlock.size > MAX_LIST_BYTES) throw new Error("The mod installer's file list is damaged.");
    const dataBlock = blocks.get(BLOCK_FILE_DATA);
    const files = parseFileList(await unpackList(handle, listBlock, destDir, sevenZip), fileSize - dataBlock.start - 4);

    await fsp.mkdir(destDir, { recursive: true });
    // Inside the destination, so finished files move into place on the same drive.
    scratch = await fsp.mkdtemp(path.join(destDir, ".playbound-unpack-"));
    await fsp.mkdir(path.join(scratch, "in"));

    const bzipped = [];
    for (const [index, entry] of files.entries()) {
      const target = path.join(destDir, ...entry.segments);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      const packed = await readAt(handle, dataBlock.start + 4 + entry.offset, entry.packedSize);
      const method = packed.length ? packed[0] : STORED;
      const payload = packed.subarray(1);
      if (entry.size === 0) {
        await fsp.writeFile(target, "");
      } else if (method === BZIP2) {
        const id = String(index);
        await fsp.writeFile(path.join(scratch, "in", `${id}.bz2`), payload);
        bzipped.push({ id, file: entry, target });
      } else if (method === ZLIB || method === STORED) {
        const data = method === ZLIB ? inflate(payload, entry.size) : payload;
        if (data.length !== entry.size) throw new Error(`The mod installer is damaged at ${entry.segments.join("/")}.`);
        await fsp.writeFile(target, data);
      } else {
        throw new Error(`The mod installer uses an unknown compression (${method}).`);
      }
      onPercent?.(Math.floor(((index + 1) / files.length) * (bzipped.length ? 60 : 100)));
    }
    await unpackBzip2(bzipped, scratch, sevenZip);
    onPercent?.(100);
    return files.map((entry) => entry.segments.join("/"));
  } finally {
    await handle.close();
    if (scratch) await fsp.rm(scratch, { recursive: true, force: true });
  }
}

function inflate(payload, size) {
  return zlib.inflateSync(payload, { maxOutputLength: Math.max(size, 1) });
}

async function unpackList(handle, block, destDir, sevenZip) {
  const data = await readAt(handle, block.start, block.size);
  const size = data.readUInt32LE(0);
  if (size > MAX_LIST_BYTES) throw new Error("The mod installer's file list is damaged.");
  const method = data[4];
  const payload = data.subarray(5);
  if (method === STORED) return payload;
  if (method === ZLIB) return inflate(payload, size);
  if (method !== BZIP2) throw new Error(`The mod installer uses an unknown compression (${method}).`);
  await fsp.mkdir(destDir, { recursive: true });
  const scratch = await fsp.mkdtemp(path.join(destDir, ".playbound-list-"));
  try {
    await fsp.mkdir(path.join(scratch, "in"));
    await fsp.writeFile(path.join(scratch, "in", "list.bz2"), payload);
    const target = path.join(scratch, "list.bin");
    await unpackBzip2([{ id: "list", file: { size, segments: ["file list"] }, target }], scratch, sevenZip);
    return await fsp.readFile(target);
  } finally {
    await fsp.rm(scratch, { recursive: true, force: true });
  }
}

module.exports = { isClickteamInstaller, extractClickteamInstaller };
