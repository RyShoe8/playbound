/**
 * CloudSaves — deciding what to sync, and moving it.
 *
 * SaveData.js owns the dangerous local half (snapshot, restore, prune). This
 * module owns the question that comes before it: given what is on this machine
 * and what is on the server, which way should data move — if either?
 *
 * That decision is deliberately a pure function. Sync bugs are the ones that
 * lose people's progress, and "upload when we should have downloaded" is not
 * something to discover in production, so `decideSync` can be exercised
 * exhaustively without a network or a filesystem.
 *
 * The rule throughout: when the answer is not obvious, do nothing and ask.
 * A conflict left for the player to resolve costs them a click; a conflict
 * resolved wrongly costs them a save file.
 */

/**
 * @typedef {object} SyncState
 * @property {string | null} localUpdatedAt   ISO time the local saves last changed.
 * @property {string | null} remoteUpdatedAt  ISO time the newest remote snapshot was taken.
 * @property {string | null} lastSyncedAt     ISO time of the last successful sync, if any.
 * @property {string | null} lastSyncedDevice Device id that performed it.
 * @property {string} deviceId                This machine.
 */

/**
 * @typedef {object} SyncDecision
 * @property {"upload"|"download"|"conflict"|"noop"} action
 * @property {string} reason  Shown to the player when it matters; always logged.
 */

function ms(iso) {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/** Clock skew between machines is normal; treat near-identical times as equal. */
const SKEW_TOLERANCE_MS = 5000;

/**
 * Which way should saves move?
 *
 * The interesting case is the third one. If both sides changed since the last
 * sync, whichever is newer is not necessarily the one worth keeping — the older
 * edit may be a long session on another machine. Newest-wins would silently
 * discard it, so this reports a conflict and lets the player choose.
 *
 * @param {SyncState} state
 * @returns {SyncDecision}
 */
function decideSync(state) {
  const local = ms(state.localUpdatedAt);
  const remote = ms(state.remoteUpdatedAt);
  const synced = ms(state.lastSyncedAt);

  if (local === null && remote === null) {
    return { action: "noop", reason: "No saves on this machine or in the cloud yet." };
  }
  if (local === null) {
    return { action: "download", reason: "No local saves — restoring from the cloud." };
  }
  if (remote === null) {
    return { action: "upload", reason: "No cloud copy yet — uploading this machine's saves." };
  }

  if (Math.abs(local - remote) <= SKEW_TOLERANCE_MS) {
    return { action: "noop", reason: "Cloud and local saves already match." };
  }

  // Never synced before, and both sides have data that did not come from each
  // other. Nothing here can tell us which is wanted.
  if (synced === null) {
    return {
      action: "conflict",
      reason: "Saves exist both here and in the cloud, and this machine has not synced before.",
    };
  }

  const localChanged = local > synced + SKEW_TOLERANCE_MS;
  const remoteChanged = remote > synced + SKEW_TOLERANCE_MS;

  if (localChanged && remoteChanged) {
    return {
      action: "conflict",
      reason: "Saves changed here and on another device since the last sync.",
    };
  }
  if (localChanged) {
    return { action: "upload", reason: "This machine has newer progress." };
  }
  if (remoteChanged) {
    return { action: "download", reason: "Another device has newer progress." };
  }

  /*
   * Neither side is newer than the last sync, yet their timestamps differ.
   * That should not happen, so rather than pick one, keep both: uploading is
   * additive — it adds a snapshot to history without overwriting anything the
   * player can still restore.
   */
  return {
    action: "upload",
    reason: "Timestamps disagree but neither is newer than the last sync; preserving both.",
  };
}

/**
 * Newest modification time anywhere under a directory, as an ISO string.
 *
 * Directory mtimes are unreliable across platforms — a change to a file deep in
 * the tree does not always bubble up — so this walks the files themselves.
 */
async function newestMtime(fsp, path, dir, { skip, filter } = {}) {
  let newest = null;
  if (filter) {
    // A filtered root may be the entire game installation. Logs and game
    // updates must not look like newer progress or cause false conflicts.
    for (const relative of await require("./filteredSaves").selectedFiles(dir, filter)) {
      const stat = await fsp.stat(path.join(dir, relative));
      if (newest === null || stat.mtimeMs > newest) newest = stat.mtimeMs;
    }
    return newest === null ? null : new Date(newest).toISOString();
  }
  async function walk(current) {
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch (error) {
      if (current === dir && error.code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      if (skip && skip.has(entry.name.toLowerCase())) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        const st = await fsp.stat(full);
        if (newest === null || st.mtimeMs > newest) newest = st.mtimeMs;
      }
    }
  }
  await walk(dir);
  return newest === null ? null : new Date(newest).toISOString();
}

/**
 * Build the sync client.
 *
 * Every dependency is injected — network, archiving, the local snapshot engine
 * — so this file stays testable and does not reach back into main.js.
 *
 * @param {object} deps
 * @param {() => string} deps.apiBase
 * @param {(url: string, init?: object) => Promise<Response>} deps.authedFetch
 * @param {object} deps.saveData          SaveData instance.
 * @param {(dir: string, zipPath: string) => Promise<void>} deps.zipDir
 * @param {(zipPath: string, destDir: string) => Promise<void>} deps.unzip
 * @param {() => string} deps.tempDir
 */
function cloudError(message, status) {
  return Object.assign(new Error(message), { httpStatus: status });
}

async function saveStage(stage, work) {
  try { return await work(); } catch (error) {
    error.saveStage = stage;
    throw error;
  }
}

const { storageEditionFor, checkSaveOwnership, assertSteamSnapshotOwner } = require("./steamAccountSaves");

function createCloudSaves({ apiBase, authedFetch, saveData, zipDir, unzip, tempDir, fsp, path, log = () => {} }) {
  function endpoint(gameSlug, editionSlug, suffix = "") {
    return (
      `${apiBase()}/api/launcher/saves/${encodeURIComponent(gameSlug)}` +
      `/${encodeURIComponent(editionSlug || "official")}${suffix}`
    );
  }

  async function remoteInfo(gameSlug, editionSlug, { owner = null, assertCurrent = null, beforeAssert = null } = {}) {
    await checkSaveOwnership(null, owner, assertCurrent, beforeAssert);
    const res = await authedFetch(endpoint(gameSlug, storageEditionFor(editionSlug, owner)), { method: "GET" });
    if (res.status === 404) return {snapshots:[]};
    if (res.status === 503) throw cloudError("Cloud saves aren't switched on yet.", 503);
    if (res.status === 401) throw cloudError("Sign in to PlayBound to use cloud saves.", 401);
    if (!res.ok) throw cloudError(`Couldn't read cloud saves (${res.status})`, res.status);
    const data = await res.json();
    if (!Array.isArray(data?.snapshots)) throw Object.assign(new Error("Invalid cloud save list response"), { code: "INVALID_RESPONSE" });
    await checkSaveOwnership(null, owner, assertCurrent, beforeAssert);
    return data;
  }
  async function listRemote(...args) {
    return (await remoteInfo(...args)).snapshots;
  }
  async function setEnabled(slug, edition, enabled, {owner=null,assertCurrent=null,beforeAssert=null}={}) {
    if (typeof enabled !== "boolean") throw Error("Invalid cloud save setting");
    await checkSaveOwnership(null,owner,assertCurrent,beforeAssert);
    const res = await authedFetch(endpoint(slug,storageEditionFor(edition,owner)),{
      method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({enabled})
    });
    if (!res.ok) throw cloudError("Could not change cloud saves. Check your connection.",res.status);
    return res.json();
  }

  /**
   * Push the current saves.
   *
   * Snapshots locally first, so there is always an exact local copy of whatever
   * was sent — a half-finished upload then costs nothing. The archive goes
   * straight to storage through a presigned URL rather than through our API,
   * which is what makes a 200MB save possible at all.
   */
  async function upload(gameSlug, editionSlug, saveDir, { capturedSnapshot = null, expectedSnapshotId, maxSnapshotMb = null, only = null, filter = null, owner = null, assertCurrent = null, beforeAssert = null } = {}) {
    await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
    const snap = capturedSnapshot || await saveStage("snapshot", () => saveData.snapshot(gameSlug, editionSlug, saveDir, {
      reason: "cloud-upload",
      maxSnapshotMb,
      only,
      filter,
      owner,
      assertCurrent,
      beforeAssert,
    }));
    if (snap.status !== "captured") return { status: snap.status, ...snap };

    const zipPath = path.join(tempDir(), `pb-save-${gameSlug}-${snap.id}.zip`);
    try {
      await saveStage("archive", () => zipDir(snap.dir, zipPath));
      const { size } = await fsp.stat(zipPath);
      await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
      const res = await authedFetch(endpoint(gameSlug, storageEditionFor(editionSlug, owner)), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ snapshotId: snap.id, bytes: size, expectedSnapshotId }),
      });

      if (res.status === 409) return { status: "conflict" };
      if (res.status === 413) {
        const body = await res.json().catch(() => ({}));
        return { status: "too-large", message: body.message, bytes: size };
      }
      if (!res.ok) throw cloudError(`Couldn't start upload (${res.status})`, res.status);

      const { uploadUrl, confirm } = await res.json();
      await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
      const put = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "content-type": "application/zip", "content-length": String(size) },
        body: await fsp.readFile(zipPath),
      });
      if (!put.ok) throw cloudError(`Upload rejected by storage (${put.status})`, put.status);

      await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
      if(confirm){
        const ack=await authedFetch(endpoint(gameSlug, storageEditionFor(editionSlug,owner)),{
          method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({snapshotId:snap.id,confirm:true})
        });
        if(!ack.ok)throw cloudError("Could not verify the cloud copy. Local backup retained.",ack.status);
      }
      log(`uploaded ${gameSlug} save ${snap.id} (${size} bytes)`);
      return { status: "uploaded", snapshotId: snap.id, files: snap.files, bytes: size };
    } finally {
      await fsp.rm(zipPath, { force: true }).catch(() => {});
    }
  }

  /**
   * Pull a snapshot down and put it in place.
   *
   * Restoring goes through SaveData rather than unpacking straight over the
   * save folder, so the same safety snapshot is taken as any other restore and
   * a bad cloud copy stays undoable.
   */
  async function download(gameSlug, editionSlug, saveDir, snapshotId = null, { only = null, filter = null, owner = null, assertCurrent = null, beforeAssert = null } = {}) {
    await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
    const res = await authedFetch(
      endpoint(gameSlug, storageEditionFor(editionSlug, owner), `/download${snapshotId ? `?snapshot=${encodeURIComponent(snapshotId)}` : ""}`),
      { method: "GET" }
    );
    if (res.status === 404) return { status: "none" };
    if (!res.ok) throw cloudError(`Couldn't fetch cloud save (${res.status})`, res.status);
    const { downloadUrl, snapshotId: id } = await res.json();
    if (!require("./SaveData").isSafeSnapshotId(id)) throw new Error("Cloud returned an invalid snapshot id");

    const zipPath = path.join(tempDir(), `pb-save-dl-${gameSlug}-${id}.zip`);
    let staging = null;
    try {
      const blob = await fetch(downloadUrl);
      if (!blob.ok) throw cloudError(`Storage refused the download (${blob.status})`, blob.status);
      await fsp.writeFile(zipPath, Buffer.from(await blob.arrayBuffer()));

      // Unpack into the local snapshot store, then restore from it, so the
      // cloud copy becomes an ordinary entry in the player's history.
      const localDir = path.join(saveData.gameRoot(gameSlug, editionSlug, { owner }), id);
      if (owner) {
        // Never merge an archive into an existing snapshot: a missing owner
        // file must not inherit stale metadata from a previous extraction.
        const parent = saveData.gameRoot(gameSlug, editionSlug, { owner });
        await fsp.mkdir(parent, { recursive: true });
        staging = await fsp.mkdtemp(path.join(parent, ".download-"));
        await saveStage("extract", () => unzip(zipPath, staging));
        await checkSaveOwnership(filter, owner, assertCurrent, beforeAssert);
        const metadataPath = path.join(staging, ".playbound-snapshot.json");
        const metadataStat = await fsp.lstat(metadataPath);
        if (!metadataStat.isFile() || metadataStat.isSymbolicLink()) throw new Error("Invalid Steam snapshot metadata");
        const meta = JSON.parse(await fsp.readFile(metadataPath, "utf8"));
        assertSteamSnapshotOwner(meta.owner, owner);
        if (meta.id !== id || meta.gameSlug !== gameSlug || meta.editionSlug !== (editionSlug || "official")) {
          throw new Error("Steam snapshot identity does not match the requested archive");
        }
        let existing;
        try { existing = await fsp.lstat(localDir); } catch (error) { if (error.code !== "ENOENT") throw error; }
        if (existing && (!existing.isDirectory() || existing.isSymbolicLink())) throw new Error("Invalid existing snapshot directory");
        // Immutable local copy of the same id wins. SaveData still validates its owner.
        if (!existing) { await fsp.rename(staging, localDir); staging = null; }
      } else {
        await fsp.mkdir(localDir, { recursive: true });
        await saveStage("extract", () => unzip(zipPath, localDir));
      }

      const restored = await saveStage("restore", () => saveData.restore(gameSlug, editionSlug, saveDir, id, { only, filter, owner, assertCurrent, beforeAssert }));
      log(`restored ${gameSlug} from cloud save ${id}`);
      return { status: "restored", snapshotId: id, ...restored };
    } finally {
      if (staging) await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
      await fsp.rm(zipPath, { force: true }).catch(() => {});
    }
  }

  return { remoteInfo, setEnabled, listRemote, upload, download, decideSync, newestMtime,
    withSaveData: adapter => createCloudSaves({ apiBase, authedFetch, saveData: adapter, zipDir, unzip, tempDir, fsp, path, log }) };
}

module.exports = { createCloudSaves, decideSync, newestMtime, SKEW_TOLERANCE_MS };
