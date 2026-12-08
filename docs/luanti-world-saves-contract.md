# Luanti SQLite saves: final integration contract

**41/41 targeted tests pass**, including actual local/cloud IPC with real CloudSaves transport orchestration, two-game exclusion/foreign-archive rejection, all five H safety regressions, and old-launcher fail-closed behavior. Source-reviewed and synthetic; **not gameplay tested**. No DB apply or release performed here.

## API and selector

`bindRuntime({ descriptor, contextFor, saveData, scratchRoot, withClosedWorlds, assertCurrent, validateDependencies })` returns `{ adapter, directory, assertCurrent, capability, selectedGameId }`.

Selector: `path.directory = { requires: "luanti-worlds", path: { version: 1, distribution: "luanti-5.18.1-win64-zip" } }`. Six guarded base/edition records in `cloud-completion-G3-luanti.requires-launcher.json` pass strict launchFixesSchema. No generic files/filter list is allowed. Resolution requires a positive binding; no legacy whole-world fallback. I routes local operations through the adapter and cloud operations through `withSaveData(adapter)`.

Runtime context supplies actual platform/executable/launchArgs. Only the reviewed Windows portable bin/luanti.exe route is accepted. Executable SHA-256 must be `cdba4ab2ba76cb860de62f6be33c5ab017f22f9c78138b391f5eb32477605ba9`, from the official ZIP with verified digest `f83e985f3cad0ea69bc121086a15f2fdb726f282ff5e429fe998df91fa33d2fc`. No binary was executed for verification. Runtime and dependency identities are rechecked during writes. Unix/Wine/nonportable and unknown/custom launch inputs remain outside scope.

## Edition isolation

The normalized actual `--gameid` argument supplies immutable selectedGameId; display-name arguments do not change scope. No new catalog descriptor field is needed. Snapshots, safety history and uploads include only worlds with that gameid. Other-game live worlds are identified from bounded world.mt metadata and their DBs/dependencies are excluded. Every incoming archived world must match selectedGameId or restore rejects before any live write. Other editions' live worlds remain unchanged, including during fresh selected-world restore. Base launch with no gameid intentionally covers all eligible worlds. Changed launch gameid invalidates the binding.

## Safety scope

`withClosedWorlds(work)` must hold game/server-closed launch exclusion throughout the operation; uncertain external-process ownership rejects. `validateDependencies` confirms matching installed game/mod closure; installed game.conf identities are pinned and rechecked. Caller ownership checks remain active alongside adapter checks. The dependency validator establishes installed game/mod closure, not the privacy of arbitrary mod-owned SQLite values. World mod storage is included and may contain mod-owned secrets; matching games/mods are required.

Selected worlds must explicitly declare gameid and SQLite map/player/mod-storage/auth backends. Missing older-world keys, external/custom/read-only backends and path-valued mod selections reject. Only gameid/backend/boolean mod selections enter projected world.mt; existing private settings/auth stay local. Auth databases and world.mt connection metadata are excluded. This exclusion does not inspect or sanitize mod-storage DB contents.

Map/players/mod-storage DBs may be absent before first use. Orphan sidecars, metadata-only archived worlds, truncated/invalid SQLite headers/page alignment, hot journals and malformed WALs reject. Empty live worlds return no-saves. Reads use bounded/streaming no-follow handles and identity/hash checks; symlinks/hardlinks reject. This is not a full SQLite integrity checker.

Existing-world restore requires matching projected world and map-generation metadata; environment progress restores with DBs. Fresh root/world restore validates first and requires reviewed v7 map_meta/env_meta projections plus installed dependencies. Other mapgens/custom metadata require review. Transactions preserve unrelated worlds/settings/auth and roll back partial writes; failed rollback retains recovery files. Game/mod packages and arbitrary mod-owned files are not reconstructed.

## Evidence and release status

Source pin: Luanti5.18.1 `d4692a50d06084b2ad422a8c6b050693563225af`; primary source/asset hashes are in adjacent G3 research JSON. All16 G3-Luanti/G4 public expected guards matched at the saved receipt timestamp. Actual schema validates both waves; notices are <=300 characters.

The earlier generic-filter dispatch blocker is resolved in I's integration. Final focused command: `node --test launcher/services/main/luantiIpcIntegration.test.js launcher/services/luantiEditionIsolation.test.js launcher/services/luantiWorldSaves.test.js launcher/services/luantiRuntimeBinding.test.js launcher/services/luantiSafetyReview.test.js launcher/services/luantiRoutingIntegration.test.js` — **41 passed, zero failed**. G4 remains30 tests; G5 reviews13 tests and three explicit technical exclusions. No full-suite result after this isolation change is claimed. Final broader integration/release checks and physical gameplay acceptance remain release-owner gates. Source frozen after this report.
