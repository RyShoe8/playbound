# Effective RetroArch save context — implementation and integration contract

Implemented in `launcher/services/effectiveRetroArchSaveContext.js`, with synthetic fixtures and actual SaveData snapshot/restore tests in its adjacent test file. Source reviewed; synthetic restore verified; **not gameplay tested**. No real ROM, emulator execution, personal saves, configuration writes, migration, database writes or shared resolver edits were needed.

## Integrated resolver contract

Call `resolveEffectiveRetroArchSaveContext(input, {createDirectories: true})` before restore/spawn, while `romFile`, `runtime.binary`, `runtime.corePath`, selected `core`, and final argv remain available in the emulator launch branch. Input is:

```js
{
  runtimeVersion: '1.19.1',
  runtimeBinary: runtime.binary,
  corePath: runtime.corePath,
  romPath: romFile,
  core,                       // 'gambatte' or 'fbneo'
  coreLibraryName,             // 'Gambatte' or 'FinalBurn Neo', trusted managed-core descriptor
  driverName,                 // FBNeo only: canonical driver from selected launch descriptor
  args                        // EXACT final argv, including explicit --config and -L
}
```

`managedRetroArchSaveLaunch.prepareManagedRetroArchSaveLaunch` binds an existing adjacent managed `retroarch.cfg` explicitly in final argv. Main retains that descriptor; `currentManagedRetroArchSaveLaunch` rebuilds the current manual-operation descriptor. Neither helper creates a replacement base config or modifies preferences. Missing or unproven config remains blocked (`EXPLICIT_CONFIG_REQUIRED`). Relative arguments, save CLI redirects, subsystems, multiple contents and netplay clients are unsupported; host `-H` is accepted. All supplied file arguments must be absolute.

On `{ok:true}`, use **both** `directory` and exact `files` as the SaveData filter; never use the directory alone. On `{ok:false,reason}`, disable that cloud-save route, preserving ordinary launching and local data. Return reasons contain no raw config/credential data. `consultedConfigs` contains local paths and hashes only; do not upload it as player telemetry. Persist the launch descriptor locally for post-exit resolution. Re-resolve immediately before every backup/restore and after exit: if `fingerprint` changes, invalidate the stale context and recompute rather than restoring into its old directory. Fingerprint is a local invalidation token, including config absence/presence and artifact metadata; it is **not** a content authenticity hash or portable snapshot identity. Normal filesystem races still require the parent SaveData path safeguards.

The module defaults to read-only. `createDirectories:true` creates only missing intended sorting/core subdirectories under the already-existing configured save root. It never creates a guessed base, changes config, moves existing data, or merges save roots. Root/path symlinks, invalid UTF-8, configs over 1 MiB, include/reference directives, duplicate keys, malformed syntax, missing explicit booleans and default/relative roots fail closed. Config handles close in `finally`. Portable `:/` and `:\` roots are interpreted relative to the actual runtime binary directory. Supported precedence is base, ordered append files, core override, content-directory override, content override; sorting appends content-directory then core library name.

## Exact route selection

- **Deadeus:** managed Gambatte, actual `.gb`/`.gbc` selected ROM only. The exact payload is `<actual ROM stem>.srm` in the effective sorted save directory. No archive/slug-derived filename, sibling games, RTC claim, state files, BIOS or preferences. No real ROM is necessary to validate this resolver contract.
- **Baseball Stars 2 (`baseball-stars-2`):** managed FBNeo `bstars2.zip` with canonical selected driver `bstars2`: `<effective save directory>/fbneo/bstars2.fs` and optional `bstars2.memcard`.
- **Soccer Brawl:** managed FBNeo `socbrawl.zip` with canonical selected driver `socbrawl`: `<effective save directory>/fbneo/socbrawl.fs` and optional `socbrawl.memcard`.

The sports names are corroborated by the existing `retroArchNetplay.js` launch descriptors and upstream driver registrations. Clones, renamed ZIPs, other editions/engines and netplay joiners are not selected by these mappings. NVRAM can contain scores/settings inseparable from game persistence; no credentials are selected. Shared memory-card mode is deliberately excluded because `shared.memcard` belongs to multiple games; full progress stored only on a shared card is outside this route. Per-game card inclusion does not promise that a particular game/mode uses one. States are excluded, avoiding unsupported core-version state portability claims.

Launch-state binding, save-context/filter wiring and catalog/schema gating are integrated in this checkout and require the next launcher release. Three guarded capability operations are prepared in `cloud-completion-F4-retroarch.requires-launcher.json`; none is a literal directory fallback. Restrict initial rollout to the verified managed Windows route; Unix parsing support is not evidence for a native Mac/Linux install route. Preserve existing Windows/edition recipes and unrelated fixes. Old clients must resolve an unrecognized capability to null; do not fall back to exeDir or a whole shared core directory.

## Primary source evidence

- [Gambatte official core documentation](https://docs.libretro.com/library/gambatte/#directories) identifies library name `Gambatte` and battery `.srm` in the frontend save directory.
- [RetroArch v1.19.1 configuration.c](https://github.com/libretro/RetroArch/blob/v1.19.1/configuration.c): `config_load_file` applies base, append then override stacks; `config_load_override` builds library-name/core, content-directory and game override files in that order. Explicit missing save directories are ignored by upstream, so this resolver blocks rather than guessing the fallback.
- [RetroArch v1.19.1 runloop.c](https://github.com/libretro/RetroArch/blob/v1.19.1/runloop.c): `runloop_path_set_redirect` implements content-directory/core sorting and `.srm` naming; `RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY` exposes `runloop_st->savefile_dir` to cores. Netplay-client redirect is conservatively unsupported.
- [RetroArch literal config parser](https://github.com/libretro/RetroArch/blob/v1.19.1/libretro-common/file/config_file.c): `config_append_file` replaces map entries; quoted backslashes are literal. The implemented parser intentionally accepts a strict subset and does not evaluate includes.
- [RetroArch portable path expansion](https://github.com/libretro/RetroArch/blob/v1.19.1/libretro-common/file/file_path.c): `fill_pathname_expand_special` maps colon-prefixed paths to application directory.
- [Pinned FBNeo libretro.cpp](https://github.com/libretro/FBNeo/blob/a576472c7dac3c7f4dde76a5f435cbbefb63af2c/src/burner/libretro/libretro.cpp): receives frontend save directory, appends `/fbneo/`, loads/saves `<driver>.fs` through BurnNvramLoad/Save, selects `<driver>.memcard` only in per-game mode (otherwise `shared.memcard`). Reviewed pinned file matches downloaded master byte-for-byte; SHA-256 `e486445a53e64f352be104126d88d5c2aa427ef9438ae31dae0acb22edaa03eb`.
- [Pinned FBNeo Neo Geo drivers](https://github.com/libretro/FBNeo/blob/a576472c7dac3c7f4dde76a5f435cbbefb63af2c/src/burn/drv/neogeo/d_neogeo.cpp): `BurnDrvBstars2` registers `bstars2`, `BurnDrvSocbrawl` registers `socbrawl`; SHA-256 `5352914f1708ebc02183a85a24d2d1baab68aa08b711c222426f880f703f2bb4`.

ManagedRetroArch pins frontend 1.19.1 but downloads nightly cores. Parent must keep core-library/driver descriptors tied to the actual managed core selection and re-review changed core storage semantics; a matching filename alone is not proof of an arbitrary custom core. The resolver intentionally rejects other runtime versions. This supersedes F3's missing effective-root capability for supported routes; Castlevania's separately established device-bound campaign format remains unchanged.

## Validation

Run `node --test launcher/services/effectiveRetroArchSaveContext.test.js`. Twenty resolver tests cover exact SaveData backup/restore for all three routes, sibling/shared-file preservation, config precedence and newly appearing overrides, content/core sorting, changed-core invalidation, malformed/oversized/non-UTF8 configuration, unsupported launch arguments, missing roots and symlink refusal. Synthetic success does not establish real-game persistence or cross-version gameplay compatibility.

## Read-consistency review and real config check

Post-read validation now compares descriptor type, device/inode, size, mtime and ctime, requires the byte count to match, and repeats pathname/ancestor inspection before accepting parsed settings. A replacement path or changed descriptor blocks resolution; the handle always closes. Tests inject same-size rewrites, truncation and replacement-path metadata (a real separate file, modeled because Windows may deny replacement while open). This guards observed concurrent changes, not an atomic filesystem transaction across every config in the stack.

The installed managed Windows `retroarch.cfg` was parsed successfully in full without retaining/outputting unrelated fields. Its six allowlisted values are recorded in the companion JSON. All four required booleans were present. This is an observed installed runtime configuration, **not proof that every pristine archive or user config supplies them**. Missing booleans remain blocked; the launcher must not silently inject defaults over an existing player's choices.

`ManagedRetroArch.ensureRuntime` extracts the distribution without generating a base config. `prepareRetroArchLaunch` creates only `playbound-launch.cfg` (plus PUAE options where applicable), with config-save-on-exit disabled and system/config roots. The integrated binding adds `--config` only for an existing base config. Tests call the actual launch generator with the observed six-value base fixture, reject unbound append-only argv, accept explicitly bound argv, and reject each omitted boolean.

Validation: `node --test launcher/services/effectiveRetroArchSaveContext.test.js launcher/services/retroArchLaunchConfig.test.js` — **23 passed, 0 failed** (20 resolver + 3 existing launch-generator tests). No gameplay claim.

## Synchronous ownership boundary contract (parent / I)

Successful async capture now returns `assertCurrent`, a **synchronous** callback returning `undefined` or throwing `CONTEXT_CHANGED`. Pass it unchanged in SaveData/CloudSaves options alongside the exact directory/files filter; do not wrap in async or substitute a Promise. Existing `steamAccountSaves.assertSaveOwnership` invokes it synchronously, including before restore safety snapshots. Tests exercise real SaveData snapshot/restore rejection with a stale config. No edits to I/H/J-owned integration files are needed for callback compatibility.

The callback rereads every consulted config with a bounded synchronous fd loop, pre/post fstat and pathname/ancestor checks, finally closes descriptors, compares captured SHA-256 hashes, verifies previously absent overrides remain absent, and checks actual ROM/core/runtime metadata and save path safety. Initial capture also calls it before returning, detecting stack changes during async capture. It does not persist or execute code from configs. Keep this callback local; it is not serializable cloud metadata. The bounded work is up to 14 config files of 1 MiB each and may synchronously block while reading; parent should invoke only at existing ownership safety boundaries, not a UI polling loop.

Mapping correction: the assigned inventory game is **baseball-stars-2**, not baseball-stars. Pinned `d_neogeo.cpp` lines 4311–4313 register `BurnDrvBstars2`, driver `bstars2`, title Baseball Stars 2. Existing managed core and netplay descriptors agree. Synthetic roundtrip now uses `bstars2.zip`; the identity-mismatch regression explicitly rejects driver `bstars` for that ROM. Native GOG executable is a separate route and is not activated by this managed-core descriptor.

## Integrated binding and gated wave (final contract)

The only binding helper is I's `managedRetroArchSaveLaunch.js`, already called by main and rebuilt for manual IPC by `currentManagedRetroArchSaveLaunch`. The retained async resolver supplies the synchronous `assertCurrent` callback. `saveOperations.prepare` awaits capture, validates catalog core and driverName against resolver identity, and threads the callback through existing safety boundaries. `saveLocations.policyFor` derives exact filenames from the binding; the catalog supplies no broad wildcard.

Three fresh guarded operations are in `cloud-completion-F4-retroarch.requires-launcher.json`. The selector shape matches I's actual implementation: `{requires:"effective-retroarch",path:{core:"gambatte"}}`, or `{requires:"effective-retroarch",path:{core:"fbneo",driverName:"bstars2"}}` / driverName `socbrawl`. Use `driverName`, not `driver`. Until binding succeeds the root is null. Old clients do not recognize the selector. H schema support is now present and strict validation passed; next launcher release is required before activation. No native GOG executable or different ROM/driver inherits this managed-runtime contract.

Desktop Windows v1.19.1 `configuration.c:open_default_config_file` tries executable-adjacent `retroarch.cfg` before APPDATA. I's helper explicitly binds that existing file, preserving already-explicit config arguments; malformed/unsafe files are subsequently refused by the resolver. No preferences are overwritten.

Official archive inspection: `https://buildbot.libretro.com/stable/1.19.1/windows/x86_64/RetroArch.7z`, 186122625 bytes, SHA-256 `49b13c10a8962c82b8dbffb6524f49d824a264c58e6d6ec4f27934d110168600`. Listing contains `RetroArch-Win64/retroarch.default.cfg` (34183 bytes), **no retroarch.cfg**. No bundled executable was run. Fresh installs without a complete active config remain unsupported until RetroArch has produced one; no copied defaults or assumed missing booleans. The installed managed config was independently checked above.

Validation uses `effectiveRetroArchSaveContext.test.js`, I's `managedRetroArchSaveLaunch.test.js`, `retroArchLaunchConfig.test.js`, and `cloudCompletionF4.test.js`. Tests cover actual launch/manual reconstruction and after-play restore for the three assigned games, config staging races, exact sibling exclusions and catalog identity mismatches. Not gameplay tested.

Final shared-checkout validation: **30 RetroArch-related tests passed** (20 context, 4 I-managed integration, 3 catalog identity, 3 launch generator); **46 passed** when including 16 F5 edition tests. Strict offline wave validation passed all 3 F4 operations. No DB writes or gameplay test. `bindManagedRetroArchSave` in I’s helper enforces actual managedRoot/runtime/core path and catalog core/driverName; policy uses its exact filter.files.

## CI portability

Pure resolver and catalog fixtures run on all hosts. The four `managedRetroArchSaveLaunch.test.js` integration cases explicitly skip non-Windows hosts because the production managed binding supports Windows only. These use synthetic ROM/core markers and never execute an emulator or download dependencies. No native Linux/macOS execution or gameplay testing is claimed.
