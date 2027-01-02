"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { workerData, parentPort, isMainThread } = require("node:worker_threads");

function relativeName(name) {
  const parts = name.split(/[\\/]/);
  if (parts.some(part => !part || /[<>:"|?*\x00-\x1f]|[ .]$/.test(part) ||
    /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))) {
    throw new Error("Invalid path in RAR archive");
  }
  return parts.join(path.sep);
}

function checkTarget(root, name, directory) {
  let current = root;
  for (const part of name.split(path.sep)) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!stat) break;
    const folder = directory || current !== path.join(root, name);
    if (stat.isSymbolicLink() || (folder ? !stat.isDirectory() : !stat.isFile() || stat.nlink > 1)) {
      throw new Error("Unsafe destination for RAR entry");
    }
  }
}

async function unpack({ file, target }) {
  const { createExtractorFromFile } = require("node-unrar-js");
  const staging = fs.mkdtempSync(path.join(target, ".rar-"));
  try {
    const expected = new Map();
    const decoder = await createExtractorFromFile({
      filepath: file, targetPath: staging,
      filenameTransform(raw) {
        const name = relativeName(raw);
        if (!expected.has(name)) throw new Error("Unexpected RAR member");
        return name;
      },
    });
    const { arcHeader, fileHeaders } = decoder.getFileList();
    if (arcHeader.flags.volume || arcHeader.flags.headerEncrypted) throw new Error("Expected one unencrypted RAR");
    const seen = new Set();
    let size = 0;
    for (const header of fileHeaders) {
      const name = relativeName(header.name);
      size += header.unpSize;
      if (!Number.isSafeInteger(header.unpSize) || header.unpSize < 0 || size > 32 * 1024 ** 3 ||
          seen.size >= 100000 || seen.has(name.toLowerCase()) || header.flags.encrypted) {
        throw new Error("Unsupported or duplicate RAR member");
      }
      seen.add(name.toLowerCase());
      checkTarget(target, name, header.flags.directory);
      expected.set(name, header);
    }
    if (!size) throw new Error("No files in RAR archive");
    let written = 0;
    for (const { fileHeader } of decoder.extract().files) {
      const name = relativeName(fileHeader.name);
      const header = expected.get(name);
      if (!header || header.unpSize !== fileHeader.unpSize) throw new Error("RAR changed while extracting");
      if (!header.flags.directory) {
        const stat = fs.lstatSync(path.join(staging, name));
        if (!stat.isFile() || stat.size !== header.unpSize) throw new Error("Incomplete RAR member");
        written += stat.size;
        parentPort.postMessage(Math.floor(99 * written / size));
      }
    }
    if (written !== size) throw new Error("Incomplete RAR archive");
    // Publish only once the entire solid stream has passed the decoder's CRC checks.
    for (const [name, header] of expected) {
      checkTarget(target, name, header.flags.directory);
      const out = path.join(target, name);
      fs.mkdirSync(header.flags.directory ? out : path.dirname(out), { recursive: true });
      if (!header.flags.directory) fs.renameSync(path.join(staging, name), out);
    }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

if (!isMainThread && require.main === module) {
  unpack(workerData).then(() => parentPort.postMessage("complete"));
}
module.exports = { relativeName, checkTarget };
