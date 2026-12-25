"use strict";
/**
 * One click from "Import" to owned games on the shelf.
 *
 * Uses what this PC already knows first (the signed-in Steam account, GOG
 * Galaxy). Only when that is not enough does it ask the player to sign in to
 * the store, in a launcher window.
 */
const { CANCELED } = require("./storeSignIn");

function createOwnedImport({ request: send, signIn, steamId, galaxy, parseLibrary }) {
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

  return async function importOwned(store) {
    if (store !== "steam" && store !== "gog") throw new Error("Unknown store.");
    const known = await (store === "steam" ? publicSteam() : localGalaxy());
    if (known) return known;
    let library;
    try { library = await signIn(store); }
    catch (error) { if (error.code === CANCELED) return { status: "canceled" }; throw error; }
    const { count } = await save(library);
    return imported(count, "");
  };
}

module.exports = { createOwnedImport };
