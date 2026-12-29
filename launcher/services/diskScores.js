"use strict";

const { createHash } = require("node:crypto");

// Each reviewed floppy format has a fixed score area. Only its five records
// may vary. Never send the surrounding disk or take binary patches from a
// snapshot. Recovery starts with an independently checked local copy.
const ranks = ["TOP", "2ND", "3RD", "4TH", "5TH"];
const length = 20 + 25 * ranks.length;

function invalid() {
  throw new Error("Invalid floppy high scores. Choose a matching disk with the game closed.");
}

function validateDisk(disk, format) {
  if (disk.length !== format.size) invalid();
  const hash = createHash("sha256").update(disk.subarray(0, format.offset))
    .update(disk.subarray(format.offset + length)).digest("hex");
  if (hash !== format.digest) throw new Error("This disk does not match " + format.title + ".");
}

function encode(rows) {
  if (!Array.isArray(rows) || rows.length !== ranks.length) invalid();
  let previous = 999999999;
  return Buffer.from(JSON.stringify(rows.map(row => {
    // The on-screen keyboard also has a heart and a blank at 0x5b and 0x5c.
    if (!row || !Number.isInteger(row.score) || row.score < 0 || row.score > previous ||
        !Number.isInteger(row.stage) || row.stage < 0 || row.stage > 32 ||
        typeof row.name !== "string" || !/^[A-Z0-9 _\x5b\x5c]{8}$/.test(row.name)) invalid();
    previous = row.score;
    return {score:row.score, name:row.name, stage:row.stage};
  })));
}

function project(disk, format) {
  validateDisk(disk, format);
  // A fresh install or an emulator that did not flush the score to disk
  // must never replace a player's cloud scores with the factory defaults.
  if (createHash("sha256").update(disk).digest("hex") === format.original)
    throw new Error("No new scores on this disk. Set a high score and close the game. Check that the emulator writes to this .adf.");
  const rows = ranks.map((rank, i) => {
    const score = disk.readUInt32BE(format.offset + i * 4);
    const start = format.offset + 20 + i * 25;
    const line = disk.toString("latin1", start, start + 25);
    if (!line.startsWith(rank) || line[24] !== "\xff" || line[12] !== " " || line[21] !== " " ||
        !/^ *\d+$/.test(line.slice(3,12)) || Number(line.slice(3,12)) !== score ||
        !/^ ?\d{1,2}$/.test(line.slice(22,24))) invalid();
    return {score, name:line.slice(13,21), stage:Number(line.slice(22,24))};
  });
  return encode(rows);
}

function validateBackup(bytes) {
  if (bytes.length > 512) invalid();
  const rows = JSON.parse(bytes.toString("utf8"));
  if (!encode(rows).equals(bytes)) invalid();
  return rows;
}

function recover(disk, format, bytes) {
  validateDisk(disk, format);
  const rows = validateBackup(bytes);
  const copy = Buffer.from(disk);
  rows.forEach(({score,name,stage}, i) => {
    copy.writeUInt32BE(score, format.offset + i * 4);
    const line = ranks[i] + String(score).padStart(9) + " " + name + " " + String(stage).padStart(2) + "\xff";
    copy.write(line, format.offset + 20 + i * 25, 25, "latin1");
  });
  return copy;
}

module.exports = { project, validateBackup, recover };
