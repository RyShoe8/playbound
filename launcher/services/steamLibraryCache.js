"use strict";
// Artwork is shared across users. Intersect it with game metadata and
// distinguish the active user's history from unverified suggestions.
// This is never proof of a license or permission to access a save.
const fs = require("node:fs/promises");
const path = require("node:path");
const { cacheRoots } = require("./steamLibraryArt");
const { activeSteamId64 } = require("./ownedImport");

function keysOf(bytes, count) {
  if (count > 100000 || bytes.length > 4194304) throw Error("Invalid Steam keys");
  return bytes.toString("utf8").split("\0", count);
}

// Indexed KeyValues. Only read the type and name from the common section.
function gameName(bytes, keys) {
  let i = 0, depth = 0, common = 0, title, type;
  while (i < bytes.length) {
    const tag = bytes[i++];
    if (tag === 8) {
      if (!depth || depth === common) break;
      depth--;
      continue;
    }
    const key = keys[bytes.readUInt32LE(i)];
    i += 4;
    if (!key) return;
    if (tag === 0) {
      if (++depth > 64) return;
      if (key === "common" && depth <= 2) common = depth;
    } else if (tag === 1) {
      const end = bytes.indexOf(0, i);
      if (end < 0) return;
      if (common && depth === common) {
        if (key === "type") type = bytes.toString("utf8", i, end).toLowerCase();
        if (key === "name" && end - i <= 1024) title = bytes.toString("utf8", i, end).trim();
        if (type && type !== "game") return;
        if (type && title) return title;
      }
      i = end + 1;
    } else if ([2, 3, 4, 6].includes(tag)) i += 4;
    else if (tag === 7 || tag === 10) i += 8;
    else return;
  }
}

// Steam appinfo v42 uses separate shards. v41 has one table at EOF.
// Format reference: https://github.com/xPaw/SteamAppInfo
function readIndex(bytes, wanted, games) {
  const word = offset => bytes.readUInt32LE(offset);
  function read(id, start, end, keys) {
    if (!wanted.has(id) || start >= end || end > bytes.length || end - start > 8388608) return;
    try {
      const name = gameName(bytes.subarray(start, end), keys);
      if (name && !/\bdedicated server\b/i.test(name)) games.set(id, name);
    } catch { /* Skip just this incomplete record. */ }
  }
  if (word(0) === 0x0756442a) {
    const count = word(16), table = 44 + word(20), data = table + word(28);
    if (!count || count > 100000 || data > bytes.length || word(20) % count) return;
    const stride = word(20) / count;
    if (stride < 16) return;
    const keys = keysOf(bytes.subarray(table, data), word(24));
    for (let i = 44; i < table; i += stride) {
      const start = data + word(i + 4);
      read(word(i), start + 20, start + word(i + 8), keys);
    }
  } else if (word(0) === 0x07564429) {
    const table = Number(bytes.readBigUInt64LE(8));
    if (table < 16 || table + 4 > bytes.length) return;
    const keys = keysOf(bytes.subarray(table + 4), word(table));
    for (let i = 16; i + 8 <= table && word(i);) {
      const next = i + 8 + word(i + 4);
      if (next > table || next <= i + 68) break;
      read(word(i), i + 68, next, keys);
      i = next;
    }
  }
}

async function steamCache(home, { roots = cacheRoots, active = activeSteamId64 } = {}) {
  const dirs = await roots(home);
  if (!dirs.length) return null;
  const steamId = await active();
  const account = steamId && String(BigInt(steamId) - 76561197960265728n);
  const games = new Map(), personal = new Set();
  let budget = 256 * 1024 * 1024;
  for (const dir of dirs) {
    const wanted = new Set();
    for (const entry of await fs.readdir(dir, {withFileTypes:true}).catch(() => [])) {
      if (entry.isDirectory() && /^[1-9]\d{0,9}$/.test(entry.name)) wanted.add(Number(entry.name));
      if (wanted.size >= 10000) break;
    }
    if (!wanted.size) continue;
    const base = path.dirname(dir);
    if (account) {
      const user = path.join(base, "..", "userdata", account, "config", "librarycache");
      for (const name of await fs.readdir(user).catch(() => [])) {
        const match = /^(\d+)\.json$/i.exec(name);
        if (match && wanted.has(Number(match[1]))) personal.add(Number(match[1]));
      }
    }
    const folder = path.join(base, "appinfo");
    const files = (await fs.readdir(folder).catch(() => [])).filter(f => /^appinfo_[\da-f]{2}\.vdf$/i.test(f)).map(f => path.join(folder, f));
    if (!files.length) files.push(path.join(base, "appinfo.vdf"));
    while (files.length && budget > 0) {
      await Promise.all(files.splice(0, 4).map(async file => {
        try {
          const stat = await fs.lstat(file);
          if (!stat.isFile() || stat.size > budget || stat.size < 16) return;
          budget -= stat.size;
          readIndex(await fs.readFile(file), wanted, games);
        } catch { /* Unavailable or unsupported shard. */ }
      }));
    }
  }
  return { source:"steam-local", accountRef:steamId, games:[...games].map(([id, title]) => ({
    store:"Steam", id:String(id), title, review:!personal.has(id), cached:true,
  })) };
}
module.exports = { steamCache, readIndex };
