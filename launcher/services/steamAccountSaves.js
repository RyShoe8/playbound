"use strict";

// Read identity metadata only. Never read Steam config.vdf, localconfig.vdf,
// cookies, credentials, or game profiles here; never log VDF contents.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { steamBaseDir } = require("./main/steam");
const MAX_VDF_BYTES = 512 * 1024;
const INDIVIDUAL_BASE = 76561197960265728n;

function accountIdFromSteamId64(value) {
  if (typeof value !== "string" || !/^[1-9]\d{16}$/.test(value)) return null;
  const account = BigInt(value) - INDIVIDUAL_BASE;
  return account > 0n && account <= 0xffffffffn ? String(account) : null;
}

// Strict, bounded KeyValues reader. Duplicate keys (case-insensitive), malformed
// blocks, and unknown syntax fail closed instead of selecting a partial account.
function parseLoginUsers(text) {
  if (typeof text !== "string" || Buffer.byteLength(text) > MAX_VDF_BYTES) return null;
  let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  function token() {
    while (pos < text.length) {
      if (/\s/.test(text[pos])) { pos++; continue; }
      if (text.slice(pos, pos + 2) === "//") {
        const end = text.indexOf("\n", pos); pos = end < 0 ? text.length : end + 1; continue;
      }
      break;
    }
    if (pos === text.length) return null;
    const c = text[pos++];
    if (c === "{" || c === "}") return { brace: c };
    if (c !== '"') throw new Error("Invalid identity format");
    let value = "";
    while (pos < text.length) {
      const ch = text[pos++];
      if (ch === '"') return { value };
      if (ch === "\0" || ch === "\r" || ch === "\n") throw new Error("Invalid identity format");
      if (ch === "\\") {
        const escaped = text[pos++];
        if (escaped !== "\\" && escaped !== '"') throw new Error("Invalid identity format");
        value += escaped;
      } else value += ch;
    }
    throw new Error("Invalid identity format");
  }
  function object(depth, nested) {
    if (depth > 8) throw new Error("Invalid identity format");
    const result = new Map();
    for (;;) {
      const key = token();
      if (key === null) { if (nested) throw new Error("Invalid identity format"); return result; }
      if (key.brace === "}" && nested) return result;
      if (key.value === undefined) throw new Error("Invalid identity format");
      const normalized = key.value.toLowerCase();
      if (result.has(normalized)) throw new Error("Ambiguous identity format");
      const next = token();
      if (!next || next.brace === "}") throw new Error("Invalid identity format");
      result.set(normalized, next.brace === "{" ? object(depth + 1, true) : next.value);
    }
  }
  try {
    const root = object(0, false);
    if (root.size !== 1 || !(root.get("users") instanceof Map)) return null;
    const users = root.get("users");
    let selected = null;
    for (const [id, fields] of users) {
      const accountId = accountIdFromSteamId64(id);
      if (!accountId || !(fields instanceof Map)) return null;
      const recent = fields.get("mostrecent");
      if (recent !== undefined && recent !== "0" && recent !== "1") return null;
      if (recent === "1") {
        if (selected) return null;
        selected = accountId;
      }
    }
    return selected; // Never choose a timestamp, newest directory, or sole user without MostRecent.
  } catch { return null; }
}

// BigInt because NTFS file IDs are 64-bit. As ordinary numbers they are rounded,
// so a file and its replacement can appear to have the same identity.
function stat(filename) {
  try { return fs.lstatSync(filename, { bigint: true }); }
  catch (error) { if (error.code === "ENOENT") return null; throw new Error("Steam save identity is unreadable"); }
}

function directoryChain(filename, allowMissing = false) {
  if (typeof filename !== "string" || !path.isAbsolute(filename)) return false;
  const resolved = path.resolve(filename);
  let current = path.parse(resolved).root;
  for (const component of resolved.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, component);
    const entry = stat(current);
    if (!entry) return allowMissing;
    if (!entry.isDirectory() || entry.isSymbolicLink()) return false;
  }
  return true;
}

function readCurrentAccount(steamRoot) {
  if (!directoryChain(steamRoot) || !directoryChain(path.join(steamRoot, "config"))) return null;
  const exe = stat(path.join(steamRoot, "steam.exe"));
  if (!exe?.isFile() || exe.isSymbolicLink()) return null;
  const filename = path.join(steamRoot, "config", "loginusers.vdf");
  const info = stat(filename);
  if (!info?.isFile() || info.isSymbolicLink() || info.size > MAX_VDF_BYTES) return null;
  // Bounded read even if the file grows between stat and read. No content is logged.
  let fd;
  const same = (a, b) => b?.isFile() && !b.isSymbolicLink() &&
    a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
    a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
  try {
    fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const opened = fs.fstatSync(fd, { bigint: true });
    if (!same(info, opened) || !same(opened, stat(filename)) || !directoryChain(path.dirname(filename))) return null;
    const buffer = Buffer.alloc(MAX_VDF_BYTES + 1);
    const count = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (count > MAX_VDF_BYTES || BigInt(count) !== opened.size || !same(opened, fs.fstatSync(fd, { bigint: true })) ||
      !same(opened, stat(filename)) || !directoryChain(path.dirname(filename))) return null;
    return parseLoginUsers(buffer.subarray(0, count).toString("utf8"));
  } catch { throw new Error("Steam save identity is unreadable"); }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}

/** Windows Steam client only; input root must be the CLIENT, not a library. */
function captureSteamAccount({ steamRoot = steamBaseDir(), platform = process.platform } = {}) {
  if (platform !== "win32" || !steamRoot) return null;
  const accountId = readCurrentAccount(steamRoot);
  if (!accountId || !directoryChain(path.join(steamRoot, "userdata", accountId))) return null;
  return Object.freeze({ steamRoot: path.resolve(steamRoot), accountId });
}

/** The SteamID64 of the account signed in to Steam on this PC, or null. */
function currentSteamId64(options) {
  try {
    const account = captureSteamAccount(options);
    return account ? String(INDIVIDUAL_BASE + BigInt(account.accountId)) : null;
  } catch { return null; }
}

function validAppId(value) { return typeof value === "string" && /^[1-9]\d{0,9}$/.test(value) && BigInt(value) <= 0xffffffffn; }
function validChild(value) { return typeof value === "string" && value.length <= 250 && value.split("/").every(p => /^[A-Za-z0-9_-]+$/.test(p)); }

/** Resolve once per guarded operation; recheck the identity immediately before I/O. */
function resolveSteamAccountSave(binding, descriptor, context = {}) {
  const { appId, child, location } = descriptor || {};
  const platform = context.platform || process.platform;
  if (!binding || platform !== "win32" || !validAppId(appId)) return null;
  if (location) {
    const localPath = appId === "1623730" ? "Pal/Saved/SaveGames"
      : appId === "526870" ? "FactoryGame/Saved/SaveGames" : null;
    const allowLocal = location.root === "local-app-data" && localPath && location.path === localPath;
    if (Object.keys(descriptor).sort().join(",") !== "appId,location" ||
        Object.keys(location).sort().join(",") !== "path,root" || (location.root !== "local-low" && !allowLocal) ||
        typeof location.path !== "string" || location.path.length > 250 ||
        !location.path.split("/").every(p => /^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(p) && !p.endsWith(" "))) return null;
  } else if (!validChild(child)) return null;
  const current = captureSteamAccount({ steamRoot: binding.steamRoot, platform });
  if (!current || current.accountId !== binding.accountId) return null;
  let directory;
  if (location) {
    const home = context.home ?? context.roots?.USERPROFILE ?? require("node:os").homedir();
    if (typeof home !== "string" || !path.isAbsolute(home) || home.includes("\0")) return null;
    // Only the captured account's exact SteamID64 child, never a wildcard or
    // legacy unowned directory. Unknown selectors fail closed in older clients.
    const steamId64 = String(INDIVIDUAL_BASE + BigInt(current.accountId));
    const parent = location.root === "local-app-data"
      ? context.localAppData ?? context.roots?.LOCALAPPDATA ?? process.env.LOCALAPPDATA
      : path.join(home, "AppData", "LocalLow");
    if (typeof parent !== "string" || !path.isAbsolute(parent) || parent.includes("\0")) return null;
    directory = path.join(parent, ...location.path.split("/"), steamId64);
  } else {
    directory = path.join(current.steamRoot, "userdata", current.accountId, appId, ...child.split("/"));
  }
  if (!directoryChain(directory, true)) return null;
  return Object.freeze({ directory, owner: Object.freeze({ provider: "steam", accountId: current.accountId, appId }) });
}

/** Must run BEFORE safety snapshot, local restore, or downloaded archive restore. */
function assertSteamSnapshotOwner(savedOwner, currentOwner) {
  const valid = owner => owner && Object.keys(owner).sort().join(",") === "accountId,appId,provider" &&
    owner.provider === "steam" && typeof owner.accountId === "string" && /^[1-9]\d{0,9}$/.test(owner.accountId) &&
    BigInt(owner.accountId) <= 0xffffffffn && validAppId(owner.appId);
  if (!valid(savedOwner) || !valid(currentOwner) || savedOwner.accountId !== currentOwner.accountId || savedOwner.appId !== currentOwner.appId) {
    throw new Error("Snapshot Steam owner does not match the selected account");
  }
}

// Fits the existing server's 64-character edition namespace. Keep the actual
// edition in snapshot metadata; this private storage scope is never a catalog edition.
function storageEditionFor(editionSlug, owner) {
  if (!owner) return editionSlug || "official";
  assertSteamSnapshotOwner(owner, owner);
  const edition = crypto.createHash("sha256").update(editionSlug || "official").digest("hex").slice(0, 20);
  return `steam-${owner.appId}-${owner.accountId}-${edition}`;
}

function assertSaveOwnership(filter, owner, assertCurrent) {
  const selector = filter?.directory;
  const steamRule = selector?.steamAccount || (selector?.requires === "steam-account-root" ? selector.path : null);
  if (steamRule && !owner) throw new Error("Steam save owner binding is required");
  if (["verified-launch-root", "effective-retroarch", ...require("./nativeSaveRoots").CAPABILITIES].includes(filter?.directory?.requires) && typeof assertCurrent !== "function") {
    throw new Error("Verified save launch root recheck is required");
  }
  if (owner) {
    assertSteamSnapshotOwner(owner, owner);
    if (steamRule && steamRule.appId !== owner.appId) {
      throw new Error("Steam save app does not match the catalog selector");
    }
    if (typeof assertCurrent !== "function") throw new Error("Steam save identity recheck is required");
  }
  if (typeof assertCurrent === "function") assertCurrent();
}

// Async callers may refresh bounded external proofs before the synchronous
// ownership assertion. The supplied preflight owns its timeout/cancellation.
// Never run the assertion after a rejected preflight.
async function checkSaveOwnership(filter, owner, assertCurrent, beforeAssert = null) {
  if (beforeAssert != null) {
    if (typeof beforeAssert !== "function") throw new TypeError("Save preflight must be a function");
    await beforeAssert();
  }
  assertSaveOwnership(filter, owner, assertCurrent);
}

module.exports = { accountIdFromSteamId64, parseLoginUsers, captureSteamAccount, currentSteamId64, resolveSteamAccountSave,
  assertSteamSnapshotOwner, storageEditionFor, assertSaveOwnership, checkSaveOwnership };
