"use strict";
// Store authentication is a separate, explicit action. A failed lookup must
// never open a window, including when Steam is private or unreachable.
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const exec = promisify(execFile);
const { CANCELED } = require("./storeSignIn");
const { STORES } = require("./storeLibraries");

// Steam's running client publishes an account number even when loginusers.vdf
// has no MostRecent marker. Only use this for public library lookup, never as
// proof of game or save ownership. Do not guess from a previous user's folder.
async function activeSteamId64({ platform = process.platform, run = exec, alive = pid => process.kill(pid, 0) } = {}) {
  if (platform !== "win32") return null;
  try {
    const { stdout } = await run("reg.exe", ["query", "HKCU\\Software\\Valve\\Steam\\ActiveProcess"], {
      encoding: "utf8", windowsHide: true, timeout: 2000, maxBuffer: 8192,
    });
    const field = name => Number(new RegExp("^\\s*" + name + "\\s+REG_DWORD\\s+(0x[0-9a-f]{1,8})\\s*$", "im").exec(stdout)?.[1]);
    const account = field("ActiveUser"), pid = field("pid");
    if (!account || !pid || !alive(pid)) return null;
    return String(76561197960265728n + BigInt(account));
  } catch { return null; }
}

function createOwnedImport({ request: send, signIn, steamId, galaxy, amazon, epicCatalog, parseLibrary }) {
  // launcherJson reports a refused request in its answer instead of throwing.
  const request = async (path, options) => {
    const reply = await send(path, options);
    if (reply?.error) throw new Error(reply.error);
    return reply;
  };
  const save = (body) => request("/api/library/owned", { method: "POST", body, timeoutMs: 20000 });
  const accounts = async () => (await request("/api/library/owned", { timeoutMs: 20000 }))?.accounts || [];
  const imported = (count, account) => ({ status: "imported", count, account: account.slice(-4) });

  async function publicSteam() {
    const id = await steamId();
    if (!id) return null;
    const profile = (body) => request("/api/me/gaming-profile", { method: "POST", body, timeoutMs: 18000 });
    const reply = await send("/api/me/gaming-profile", {
      method: "POST", body: { action: "steam", profile: id }, timeoutMs: 18000,
    });
    if (reply?.error && !reply.error.startsWith("Steam returned no visible games")) throw Error(reply.error);
    const count = reply?.steam?.games;
    if (!count) return { status: "private", account: id.slice(-4) };
    // Asking for this library again also brings it back if it was hidden from Owned.
    const row = (await accounts()).find((item) => item.steamId === id);
    if (row && !row.library) await profile({ action: "connection", operation: "library", id: row.id, revision: row.revision, enabled: true });
    return imported(count, id);
  }

  async function localGalaxy() {
    const file = await galaxy(false);
    if (!file?.text) return null;
    const library = await parseLibrary(file.text, file.name);
    if (!library.accountRef || !library.games.length) return null;
    const saved = (await accounts()).find((item) => item.source === "galaxy" && item.hint === library.accountRef.slice(-6));
    // Saving without progress removes achievements the player chose to include earlier.
    if (saved?.achievements) {
      const full = JSON.parse((await galaxy(true))?.text || "{}");
      if (full.accountRef !== library.accountRef || !full.progress?.length) throw new Error("GOG Galaxy hasn’t finished syncing. Try again in a moment.");
      library.progress = full.progress;
    }
    const { count } = await save({ ...library, auto: true });
    return { ...imported(count, ""), synced: true };
  }

  async function localAmazon() {
    const { count } = await save(await amazon());
    return imported(count, "");
  }

  /** Epic's launcher knows the names it installs by. With those, an owned game gets an Install button and matches its installed copy. */
  async function withEpicNames(library) {
    const known = new Map();
    for (const game of (await epicCatalog().catch(() => null))?.games || []) {
      const namespace = game.epicArtifact.split(":")[0];
      known.set(namespace, known.has(namespace) ? null : game);
    }
    return { ...library, games: library.games.map((game) => known.get(game.id) || game) };
  }

  const local = { steam: publicSteam, gog: localGalaxy, amazon: localAmazon };
  return async function importOwned(store, signInRequested = false) {
    if (typeof store !== "string" || (!Object.hasOwn(local, store) && !Object.hasOwn(STORES, store))) throw new Error("Unknown store.");
    if (signInRequested !== true || !Object.hasOwn(STORES, store)) {
      const known = await local[store]?.();
      return known || { status: "unavailable" };
    }
    let library;
    try { library = await signIn(store); }
    catch (error) { if (error.code === CANCELED) return { status: "canceled" }; throw error; }
    const { count } = await save(store === "epic" ? await withEpicNames(library) : library);
    return imported(count, "");
  };
}

module.exports = { createOwnedImport, activeSteamId64 };
