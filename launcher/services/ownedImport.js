"use strict";
/**
 * One click from "Import" to owned games on the shelf.
 *
 * Uses what this PC already knows first (the signed-in Steam account, GOG
 * Galaxy, the Amazon Games app). Only when that is not enough does it ask the player to sign in to
 * the store, in a launcher window.
 */
const { CANCELED } = require("./storeSignIn");
const { STORES } = require("./storeLibraries");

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
    const id = steamId();
    if (!id) return null;
    const profile = (body) => request("/api/me/gaming-profile", { method: "POST", body, timeoutMs: 18000 });
    // Most Steam libraries are private, which fails here. Signing in covers those.
    const count = (await profile({ action: "steam", profile: id }).catch(() => null))?.steam?.games;
    if (!count) return null;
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
  return async function importOwned(store) {
    if (!Object.hasOwn(local, store) && !Object.hasOwn(STORES, store)) throw new Error("Unknown store.");
    const known = await local[store]?.();
    if (known) return known;
    let library;
    try { library = await signIn(store); }
    catch (error) { if (error.code === CANCELED) return { status: "canceled" }; throw error; }
    const { count } = await save(store === "epic" ? await withEpicNames(library) : library);
    return imported(count, "");
  };
}

module.exports = { createOwnedImport };
