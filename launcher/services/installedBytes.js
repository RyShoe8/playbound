"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

// Only inspect the managed edition directory. Never follow links into another
// library or the user's home. An incomplete measurement isn't a size estimate.
async function installedBytes(root, dir) {
  try {
    const base = await fs.realpath(root);
    const target = await fs.realpath(dir);
    const relative = path.relative(base, target);
    if (
      !relative ||
      relative.startsWith("..") ||
      path.isAbsolute(relative) ||
      relative !== path.relative(path.resolve(root), path.resolve(dir))
    )
      return null;
    const pending = [target];
    let bytes = 0;
    while (pending.length) {
      const folder = pending.pop();
      for await (const entry of await fs.opendir(folder)) {
        const file = path.join(folder, entry.name);
        if (entry.isDirectory()) pending.push(file);
        else if (entry.isFile()) bytes += (await fs.lstat(file)).size;
      }
    }
    return bytes;
  } catch {
    return null;
  }
}
module.exports = { installedBytes };
