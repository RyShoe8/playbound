"use strict";

// Main-process adapter: one context, owner and destination for each guarded IPC
// operation. Catalog identities stay unchanged; only storage/sync scopes vary.
const fs = require("node:fs");
const path = require("node:path");
const fsp = require("node:fs/promises");
const defaultLocations = require("./saveLocations");
const steam = require("./steamAccountSaves");

// Compare only captured gameplay files. The snapshot manifest changes every run.
async function saveFingerprint(directory) {
  const crypto = require("node:crypto");
  const digest = crypto.createHash("sha256");
  async function visit(folder, prefix) {
    const entries = await fsp.readdir(folder, { withFileTypes: true });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      const name = prefix + entry.name;
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) await visit(file, name + "/");
      else if (entry.isFile() && name !== ".playbound-snapshot.json") {
        const hash = crypto.createHash("sha256");
        for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
        digest.update(JSON.stringify([name, hash.digest("hex")]));
      }
    }
  }
  await visit(directory, "");
  return digest.digest("hex");
}

function createSaveOperations({ worldPicker, stagedWorld, saveData, cloudSaves, contextFor, loadSettings, saveSettings,
  locations = defaultLocations, captureSteamAccount = steam.captureSteamAccount,
  resolveSteamAccountSave = steam.resolveSteamAccountSave, openPath = async () => {}, luanti = null, assertNativeSaveClosed = null, beforeNativeSaveCheck = null, nativeSaveDependencies = {} }) {
  const launches = new Map();
  const key = (slug, edition) => `${slug}::${edition || "official"}`;
  const recipeSignature = (slug, context) => JSON.stringify(locations.saveRuleFor
    ? locations.saveRuleFor(slug, context) : locations.policyFor(slug, context).filter);
  async function prepare(slug, edition, launchContext) {
    const context = { ...(launchContext || contextFor(slug, edition)) };
    if (stagedWorld) {
      stagedWorld.assertCurrent();
      const ownership = {assertCurrent:stagedWorld.assertCurrent};
      const filter = {files:stagedWorld.files};
      return {context, saveDir:stagedWorld.dir, data:saveData, cloud:cloudSaves, ownership,
        syncKey:key(slug,edition), options:{filter,...ownership},
        policy:{...locations.policyFor(slug,context),filter,only:null}};
    }
    const platform = context.platform || process.platform;
    const rule = locations.steamAccountRuleFor(slug, context);
    const rootRule = locations.verifiedLaunchRuleFor?.(slug, context);
    const retroRule = locations.effectiveRetroArchRuleFor?.(slug, context);
    const usesSavedGames = locations.usesSavedGamesRoot?.(slug, context);
    const luantiRule = locations.luantiRuleFor?.(slug, context);
    const nativeRule = locations.nativeSaveRuleFor?.(slug, context);
    let nativeBinding = null;
    let beforeAssert = null;
    if (nativeRule) {
      if (typeof assertNativeSaveClosed !== "function") throw new Error("Native save lifecycle check is unavailable");
      let registrySnapshot, initialProbe = true;
      beforeAssert = context.nativeSaveBeforeAssert || (async () => {
        const current = initialProbe ? context : contextFor(slug, edition); initialProbe = false;
        assertNativeSaveClosed(slug, current.nativeSaveLaunch);
        await beforeNativeSaveCheck?.(slug, current.nativeSaveLaunch);
        if (nativeRule.requires === "syndwars-root") {
          if (typeof nativeSaveDependencies.readSyndwarsRegistry !== "function") throw new Error("Registry probe unavailable");
          registrySnapshot = await nativeSaveDependencies.readSyndwarsRegistry();
        }
        assertNativeSaveClosed(slug, current.nativeSaveLaunch);
      });
      await beforeAssert();
      let initial = true;
      nativeBinding = context.nativeSaveBinding || require("./nativeSaveRoots").bindNativeSaveRoot(nativeRule, () => {
        const first = initial;
        const current = first ? context : contextFor(slug, edition); initial = false;
        assertNativeSaveClosed(slug, current.nativeSaveLaunch, first);
        return current.nativeSaveLaunch ? { ...current.nativeSaveLaunch, gameClosed: true } : null;
      }, { ...nativeSaveDependencies, readSyndwarsRegistry: () => registrySnapshot });
      if (!nativeBinding) throw Object.assign(new Error("Native save folder could not be verified"), { code: "SAVE_ROOT_CHANGED" });
      if (context.nativeSaveBinding) {
        assertNativeSaveClosed(slug, context.nativeSaveLaunch, true);
        nativeBinding.assertCurrent();
      }
      context.nativeSaveBinding = nativeBinding;
      context.nativeSaveBeforeAssert = beforeAssert;
    }
    let luantiBinding = null;
    if (luantiRule) {
      if (!luanti) throw new Error("Luanti lifecycle binding is unavailable");
      let initial = true;
      const checkedContext = () => {
        const current = initial ? context : contextFor(slug, edition); initial = false;
        if (!Array.isArray(current.launchArgs) || current.luantiUserPathOverride) throw new Error("Luanti launch inputs are unknown or redirected");
        return current;
      };
      luantiBinding = context.luantiSaveBinding || require("./luantiRuntimeBinding").bindRuntime({
        descriptor: luantiRule, contextFor: checkedContext, saveData, scratchRoot: luanti.scratchRoot,
        assertCurrent: () => luanti.assertClosed(slug),
        withClosedWorlds: work => luanti.withClosedWorlds(slug, work),
        validateDependencies: luanti.validateDependencies,
      });
      context.luantiSaveBinding = luantiBinding;
    }
    let retroBinding = null;
    if (retroRule) {
      retroBinding = context.retroArchSaveBinding || await require("./managedRetroArchSaveLaunch")
        .bindManagedRetroArchSave(retroRule, context.retroArchLaunch, { createDirectories: true });
      if (!retroBinding.ok || platform !== "win32" || retroRule.core !== retroBinding.descriptor.core ||
          (retroRule.driverName || null) !== (retroBinding.descriptor.driverName || null)) {
        throw Object.assign(new Error("Effective emulator save context is unavailable"), { code: "SAVE_ROOT_CHANGED" });
      }
      context.retroArchSaveBinding = retroBinding;
    }
    let rootBinding = null;
    if (rootRule) {
      let initial = true;
      rootBinding = require("./verifiedLaunchRoot").bindVerifiedLaunchRoot(rootRule, () => {
        if (initial) { initial = false; return context; }
        return contextFor(slug, edition);
      });
      if (!rootBinding) throw Object.assign(new Error("Verified save launch root is unknown"), { code: "SAVE_ROOT_CHANGED" });
    }
    let owner = null;
    if (rule) {
      if (!Object.hasOwn(context, "steamAccountBinding")) {
        context.steamAccountBinding = captureSteamAccount({ platform });
      }
      const resolved = resolveSteamAccountSave(context.steamAccountBinding, rule, { ...context, platform });
      if (!resolved) throw Object.assign(new Error("Steam save account is missing, ambiguous, or changed"), { code: "SAVE_OWNER_UNKNOWN" });
      owner = resolved.owner;
    }
    const saveDir = locations.saveDirFor(slug, context);
    const policy = locations.policyFor(slug, context);
    if (nativeBinding) {
      policy.filter = { directory: nativeRule, files: [...nativeBinding.filter.files] };
      policy.only = null;
    }
    if (luantiBinding) { policy.filter = null; policy.only = null; }
    const assertCurrent = () => {
      luantiBinding?.assertCurrent();
      if (usesSavedGames && locations.saveDirFor(slug, contextFor(slug, edition)) !== saveDir) {
        throw Object.assign(new Error("Windows Saved Games destination changed"), { code: "SAVE_ROOT_CHANGED" });
      }
      if (retroBinding) {
        retroBinding.assertCurrent();
        if (JSON.stringify(contextFor(slug, edition).retroArchLaunch) !== JSON.stringify(context.retroArchLaunch)) {
          throw new Error("Effective emulator launch context changed");
        }
      }
      rootBinding?.assertCurrent();
      nativeBinding?.assertCurrent();
      if (rootBinding && rootBinding.directory !== saveDir) throw new Error("Verified save launch root changed");
      if (!owner) return;
      const current = resolveSteamAccountSave(context.steamAccountBinding, rule, { ...(rule.location ? contextFor(slug, edition) : context), platform });
      if (!current || current.directory !== saveDir) throw new Error("Steam save account changed during the operation");
      steam.assertSteamSnapshotOwner(owner, current.owner);
    };
    assertCurrent();
    const ownership = owner || rootBinding || retroBinding || usesSavedGames || luantiBinding || nativeBinding ? { owner, assertCurrent, ...(beforeAssert ? { beforeAssert } : {}) } : {};
    const data = luantiBinding?.adapter || saveData;
    const cloud = luantiBinding ? cloudSaves.withSaveData(data) : cloudSaves;
    return { context, saveDir, policy, ownership,
      data, cloud, luantiBinding,
      syncKey: key(slug, steam.storageEditionFor(edition, owner)),
      options: { only: policy.only, filter: policy.filter, ...ownership } };
  }
  function requireDirectory(operation) {
    if (!operation.saveDir) throw Object.assign(new Error("No save folder is known for this game"), { code: "SAVE_PATH_UNKNOWN" });
  }
  function accountSyncKey(settings, operation) {
    const identity = require("node:crypto").createHash("sha256").update(settings.launcherToken || "").digest("hex");
    return identity + ":" + operation.syncKey;
  }
  async function markSynced(operation, snapshotId, fingerprint = null) {
    await operation.ownership.beforeAssert?.();
    operation.ownership.assertCurrent?.();
    const settings = loadSettings();
    settings.saveCloudBaseline = { ...settings.saveCloudBaseline, [accountSyncKey(settings, operation)]: { snapshotId, fingerprint } };
    settings.saveSyncedAt = { ...settings.saveSyncedAt, [operation.syncKey]: new Date().toISOString() };
    saveSettings(settings);
  }
  async function list(slug, edition = "official") {
    let op;
    try { op = await prepare(slug, edition); }
    catch (error) {
      // Listing is read-only. If Windows will not say where Saved Games is,
      // still show the history; backup and restore keep failing closed.
      if (error?.code !== "SAVED_GAMES_UNKNOWN") throw error;
      const snapshots = await saveData.list(slug, edition, {});
      return { supported: true, saveDir: null, saveDirExists: false, saveDirUnknown: true, restoreNotice: null,
        snapshots: snapshots.map(s => ({ id: s.id, createdAt: s.createdAt || null, files: s.files ?? null, bytes: s.bytes ?? null, reason: s.reason || null })) };
    }
    if (!locations.supportsCloudSaves(slug, op.context)) return { supported: false, noLocalSaves: locations.noLocalSavesReason(slug), snapshots: [] };
    const snapshots = await op.data.list(slug, edition, op.ownership);
    const playable = await require("./resumeFiles").listPlayable(op.saveDir, op.context?.executable, op.policy.filter);
    return { supported: true, playable, saveDir: op.saveDir, saveDirExists: Boolean(op.saveDir && fs.existsSync(op.saveDir)),
      restoreNotice: op.policy.notice || null,
      snapshots: snapshots.map(s => ({ id: s.id, createdAt: s.createdAt || null, files: s.files ?? null, bytes: s.bytes ?? null, reason: s.reason || null })) };
  }
  async function snapshot(slug, edition = "official", launchContext, reason = "manual") {
    const context = launchContext || contextFor(slug, edition);
    if (reason === "after-play" && !locations.supportsCloudSaves(slug, context)) return { status: "unsupported" };
    const op = await prepare(slug, edition, context);
    if (reason === "after-play" && !op.saveDir) return { status: "no-saves" };
    requireDirectory(op);
    const result = await op.data.snapshot(slug, edition, op.saveDir, { ...op.options, reason, maxSnapshotMb: op.policy.maxSnapshotMb });
    if (result.status === "captured") await op.data.prune(slug, edition, op.policy.keep, op.ownership);
    return result;
  }
  async function restore(slug, edition = "official", snapshotId) {
    const op = await prepare(slug, edition); requireDirectory(op);
    return op.data.restore(slug, edition, op.saveDir, snapshotId, op.options);
  }
  async function syncStatus(slug, edition = "official") {
    const op = await prepare(slug, edition);
    if (!locations.supportsCloudSaves(slug, op.context)) return { supported: false };
    const settings = loadSettings();
    if (!settings.launcherToken) return { supported: true, signedIn: false };
    const [local] = await saveData.list(slug, edition, op.ownership);
    const info = cloudSaves.remoteInfo ? await cloudSaves.remoteInfo(slug, edition, op.ownership) : null;
    const remote = info?.snapshots ?? await cloudSaves.listRemote(slug, edition, op.ownership);
    const timestampFilter = op.luantiBinding ? { directory: op.saveDir,
      files: require("./luantiWorldSaves").FILES.map(file => `*/${file}`) } : op.policy.filter;
    const localUpdatedAt = stagedWorld ? stagedWorld.localUpdatedAt : (op.saveDir && await cloudSaves.newestMtime(fsp, path, op.saveDir, { filter: timestampFilter })) || local?.createdAt || null;
    await op.ownership.beforeAssert?.();
    op.ownership.assertCurrent?.();
    const lastSyncedAt = settings.saveSyncedAt?.[op.syncKey] || null;
    return { supported: true, signedIn: true, localUpdatedAt, lastSyncedAt, remote: remote[0] || null,
      enabled: info?.enabled!==false, usedBytes: info?.usedBytes, maxBytes: info?.plan?.maxAccountBytes,
      decision: cloudSaves.decideSync({ localUpdatedAt, remoteUpdatedAt: remote[0]?.uploadedAt || null, lastSyncedAt, deviceId: settings.analyticsId || "this-device" }) };
  }
  async function upload(slug, edition = "official") {
    const op = await prepare(slug, edition); requireDirectory(op);
    const result = await op.cloud.upload(slug, edition, op.saveDir, { ...op.options, maxSnapshotMb: locations.cloudPolicyFor().maxSnapshotMb });
    if (result.status === "uploaded") await markSynced(op, result.snapshotId);
    return result;
  }
  async function download(slug, edition = "official", snapshotId = null) {
    const op = await prepare(slug, edition); requireDirectory(op);
    const result = await op.cloud.download(slug, edition, op.saveDir, snapshotId, op.options);
    if (!stagedWorld && result.status === "restored") await markSynced(op, result.snapshotId);
    return result;
  }
  async function openFolder(slug, edition = "official") {
    const op = await prepare(slug, edition);
    const dir = saveData.gameRoot(slug, edition, op.ownership);
    await fsp.mkdir(dir, { recursive: true });
    return openPath(dir);
  }
  // Capture BEFORE the game starts. Missing/ambiguous identity must not prevent
  // playing; record the failure and refuse its later automatic backup instead.
  async function captureLaunch(slug, edition = "official", launchContext) {
    const token = loadSettings()?.launcherToken;
    launches.set(key(slug, edition), { token });
    try {
      const context = launchContext || contextFor(slug, edition);
      // Only account-bound saves need a pinned prelaunch context. Ordinary
      // games retain their existing exit-time install/root resolution.
      if (locations.steamAccountRuleFor(slug, context) || locations.verifiedLaunchRuleFor?.(slug, context) || locations.effectiveRetroArchRuleFor?.(slug, context) || locations.luantiRuleFor?.(slug, context) || locations.nativeSaveRuleFor?.(slug, context)) {
        const signature = recipeSignature(slug, context);
        launches.set(key(slug, edition), { token, context: (await prepare(slug, edition, context)).context, signature });
      }
    }
    catch (error) { launches.set(key(slug, edition), { error }); }
  }
  async function afterPlay(slug, edition = "official") {
    const launch = launches.get(key(slug, edition));
    launches.delete(key(slug, edition));
    const currentContext = contextFor(slug, edition);
    if (!locations.supportsCloudSaves(slug, currentContext)) return { status: "unsupported" };
    if (launch?.error) throw launch.error;
    if (launch?.context && recipeSignature(slug, currentContext) !== launch.signature) {
      throw new Error("Save recipe changed during play; refusing stale launch context");
    }
    const context = launch?.context || currentContext;
    if (!launch && (locations.steamAccountRuleFor(slug, context) || locations.verifiedLaunchRuleFor?.(slug, context) || locations.effectiveRetroArchRuleFor?.(slug, context) || locations.luantiRuleFor?.(slug, context) || locations.nativeSaveRuleFor?.(slug, context))) {
      throw new Error("Save launch owner/root was not captured; refusing after-play backup");
    }
    const captured = await snapshot(slug, edition, context, "after-play");
    if (captured.status !== "captured" || !launch?.token || loadSettings().launcherToken !== launch.token) return captured;
    const op = await prepare(slug, edition, context);
    const assertCurrent = () => {
      op.ownership.assertCurrent?.();
      if (loadSettings().launcherToken !== launch.token) throw new Error("PlayBound account changed during cloud sync");
    };
    const guarded = { ...op.options, assertCurrent };
    const limit = locations.cloudPolicyFor().maxSnapshotMb;
    if (limit != null && captured.bytes > limit * 1048576) return { ...captured, cloudStatus: "too-large" };
    const settings = loadSettings();
    const baseline = settings.saveCloudBaseline?.[accountSyncKey(settings, op)];
    const fingerprint = await saveFingerprint(captured.dir);
    if (baseline?.fingerprint === fingerprint) return { ...captured, cloudStatus: "unchanged" };
    const info = op.cloud.remoteInfo ? await op.cloud.remoteInfo(slug, edition, guarded) : null;
    if(info?.enabled===false)return { ...captured, cloudStatus:"disabled" };
    const [latest] = info?.snapshots ?? await op.cloud.listRemote(slug, edition, guarded);
    assertCurrent();
    if (latest && latest.snapshotId !== baseline?.snapshotId) return { ...captured, cloudStatus: "conflict" };
    const result = await op.cloud.upload(slug, edition, op.saveDir, { ...guarded, capturedSnapshot: captured, expectedSnapshotId: latest?.snapshotId ?? null, maxSnapshotMb: limit });
    if (result.status === "uploaded") await markSynced({ ...op, ownership: { ...op.ownership, assertCurrent } }, result.snapshotId, fingerprint);
    return { ...captured, cloudStatus: result.status };
  }
  async function setEnabled(slug,edition,enabled){
    const op=await prepare(slug,edition);
    return cloudSaves.setEnabled(slug,edition,enabled,op.ownership);
  }
  async function resumeArgs(slug,edition,executable,choice){
    const op=await prepare(slug,edition);
    return require("./resumeFiles").resumeArgs(op.saveDir,executable,op.policy.filter,choice);
  }
  const operations = { list, snapshot, restore, syncStatus, upload, download, openFolder, captureLaunch, afterPlay, setEnabled, resumeArgs };
  if (!worldPicker) return operations;
  return require("./pickedWorld").withWorldPicker(operations,
    { contextFor, loadSettings, saveSettings, worldPicker, locations, saveData, cloudSaves, openPath }, createSaveOperations);
}

module.exports = { createSaveOperations };
