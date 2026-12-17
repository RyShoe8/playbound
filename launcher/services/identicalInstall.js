"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

async function digest(file) {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

// An unchanged portable build needs no second copy for first-launch recovery.
// Check metadata before streaming any files. A mismatch or read error retains
// normal rollback behavior even if upstream reused a version number.
async function identicalInstall(a, b) {
  try {
    const pending = [""], files = [];
    for (const rel of pending) {
      const left = await fs.promises.readdir(path.join(a, rel), {withFileTypes:true});
      const right = await fs.promises.readdir(path.join(b, rel), {withFileTypes:true});
      if (left.length !== right.length) return false;
      const entries = new Map(right.map(entry => [entry.name, entry]));
      for (const item of left) {
        const other = entries.get(item.name);
        if (!other || item.isSymbolicLink() || other.isSymbolicLink()) return false;
        const child = path.join(rel,item.name);
        if (item.isDirectory() && other.isDirectory()) pending.push(child);
        else if (item.isFile() && other.isFile()) {
          const source = path.join(a,child), target = path.join(b,child);
          const x = await fs.promises.lstat(source), y = await fs.promises.lstat(target);
          if (x.size !== y.size || x.mode !== y.mode || !x.isFile() || !y.isFile()) return false;
          files.push([source,target]);
        } else return false;
      }
    }
    for (const [source,target] of files) {
      if (await digest(source) !== await digest(target)) return false;
    }
    return files.length > 0;
  } catch { return false; }
}
module.exports = { identicalInstall };
