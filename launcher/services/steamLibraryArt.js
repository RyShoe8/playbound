"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { constants } = require("node:fs");

// Steam stores both named covers and hash-named JPEGs. Only accept the
// library and header dimensions, never an arbitrary screenshot or icon.
function artworkType(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length && bytes[offset++] === 0xff) {
    const marker = bytes[offset++];
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) break;
    if (marker === 0xda || marker === 0xd9) break;
    if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8) {
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      if ([300, 600, 1200].includes(width) && height * 2 === width * 3) return "cover";
      if ((width === 460 || width === 920) && height * 460 === width * 215) return "header";
      break;
    }
    offset += length;
  }
  return null;
}

async function cacheRoots(home) {
  const bases = process.platform === "win32"
    ? [await require("./discoverStoreGames").registeredSteamRoot(),
       ...[process.env["ProgramFiles(x86)"], process.env.PROGRAMFILES].filter(Boolean).map(dir => path.join(dir, "Steam"))]
    : require("./unixLibraryLocations").unixLibraryLocations(home, process.platform).steam;
  const roots = new Set();
  for (const base of bases.filter(Boolean)) {
    try {
      const dir = path.join(await fs.realpath(base), "appcache", "librarycache");
      if (await fs.realpath(dir) === dir) roots.add(dir);
    } catch { /* Steam may only be installed in one of these locations. */ }
  }
  return [...roots];
}

async function readImage(file) {
  let handle;
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size < 12 || stat.size > 2 * 1024 * 1024 || await fs.realpath(file) !== file) return;
    handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const opened = await handle.stat();
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size !== stat.size) return;
    const bytes = Buffer.alloc(stat.size);
    const { bytesRead } = await handle.read(bytes);
    if (bytesRead !== bytes.length) return;
    const type = artworkType(bytes);
    if (type) return { type, bytes };
  } catch { /* The client may be refreshing the cache. */ }
  finally { await handle?.close(); }
}

async function findArtwork(roots, id) {
  if (typeof id !== "string" || !/^[1-9]\d{0,9}$/.test(id)) return null;
  let header;
  for (const root of roots) {
    const dir = path.join(root, id);
    const files = ["library_600x900.jpg", "library_600x900_2x.jpg", "header.jpg"].map(name => path.join(root, id + "_" + name));
    if (await fs.realpath(dir).catch(() => null) === dir) {
      const names = await fs.readdir(dir).catch(() => []);
      for (const name of names.filter(n => /^(?:library_600x900(?:_2x)?|header|[a-f0-9]{40})\.jpg$/i.test(n)).slice(0, 16)) {
        files.push(path.join(dir, name));
      }
    }
    for (const file of files) {
      const image = await readImage(file);
      if (image?.type === "cover") return image.bytes;
      if (image?.type === "header") header ??= image.bytes;
    }
  }
  return header || null;
}

module.exports = { cacheRoots, findArtwork };
