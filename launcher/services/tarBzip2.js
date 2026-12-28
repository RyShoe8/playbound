"use strict";

const path = require("node:path");
const { promisify } = require("node:util");
const exec = promisify(require("node:child_process").execFile);

// Windows tar can delegate bzip2 to a program missing from a stock PC.
// Decode only the outer stream in the caller's private staging directory.
// The caller still lists and validates the tar before extracting any entries.
async function readableTar(archive) {
  if (process.platform !== "win32" || !archive.endsWith(".tar.bz2")) return archive;
  const root = path.dirname(require.resolve("7zip-bin"))
    .replace(/([\\/])app\.asar([\\/])/, "$1app.asar.unpacked$2");
  const bin = path.join(root, "win", process.arch, "7za.exe");
  await exec(bin, ["e", "-tbzip2", "-o" + path.dirname(archive), "-y", archive], { windowsHide: true });
  return archive.slice(0, -4);
}

module.exports = { readableTar };
