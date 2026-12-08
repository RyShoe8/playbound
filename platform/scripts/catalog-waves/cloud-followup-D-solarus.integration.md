# Solarus DX located-runtime binding — final contract

Capability: **`solarus-root`**. API: `bindSolarusSaveRoot(descriptor, contextFor)` from `launcher/services/solarusSaveRoot.js`.

`descriptor` is the exact strict object in `cloud-followup-D-solarus.identity.json`: version1, platformwin32, executable/runtime-tree/quest-tree/quest.dat SHA256 values, and `writeDir: "zsdx"`. The wave is `cloud-followup-D-solarus.requires-launcher.json`; it changes only `launcherInstall.fixes`, guarded against `{saves:false}`. No installer changes. Parent handles live guard verification and staging.

The profile uses the parent's strict filtered shape: `path: {directory: {requires: "solarus-root", path: descriptor}, files: ["save1.dat", "save2.dat", "save3.dat"]}`. The schema rejects broadened/transformed file rules, and runtime still supplies its own fixed filter.

`contextFor()` returns fresh `{platform, executable, installDir, args, cwd, gameClosed}`. `gameClosed` must be exactly true both before and after verification. The selected executable must be `solarus-run.exe` immediately within `installDir`; CWD must equal that directory. The only supported final arguments are `-suspend-unfocused=no` followed by the absolute `<installDir>/data` path. The entire runtime and extracted quest must match the reviewed official packages. Custom arguments, GUI launchers, arbitrary quest locations, links/junctions, unknown platforms and browser-only handoffs fail closed.

The result is `null` on initial unsupported/mismatched input, otherwise frozen `{directory, filter:{files:["save1.dat","save2.dat","save3.dat"]}, assertCurrent}`. Recheck failures throw `SAVE_ROOT_CHANGED`. The filter is fixed by the capability, not broadened by catalog input. Separate settings are excluded; preferences coupled inside progress slots travel with them.

## Actual route and parent integration

`main.locateGameExecutable` accepts a locally selected executable; `markInstalledFromExe` records its directory. The existing `exeResolution.js` Solarus resolver requires `data/quest.dat` and adds the absolute quest argument. Thus a manually located reviewed runner with the extracted quest under `data/` is supported by an existing launch route. Selecting the external website alone supplies none of these inputs and remains unsupported. This is not a claim that the external catalog installs this package layout automatically.

Parent integration now dispatches `solarus-root`, passes `installDir`, and derives manual arguments through the same `launchFixes.resolveLaunch` used by Play. Prelaunch final arguments/CWD remain authoritative. SaveOperations supplies freshly asserted closed-game context and carries `assertCurrent` through operations even without a Steam owner. Tests exercise the actual main function by source extraction and the shared dispatcher/SaveOperations directly.

No environment proof is required for this reviewed native Windows root. Solarus2.1.4 uses PhysFS's Windows `GetUserProfileDirectoryW` process-token profile; `.solarus` is compiled in. The helper uses native `os.userInfo().homedir`, not caller-provided home or environment HOME/USERPROFILE/XDG guesses. Hashed quest metadata declares `zsdx`; the full quest hash also covers scripts capable of changing `write_dir`.

## Identity, bounds and mutation checks

Initial binding hashes runtime files and the complete quest. Canonical tree SHA256 is the hash of sorted UTF-8 records `relative/path + NUL + lowercase-file-sha256 + LF`. Runtime `data/` is hashed separately as the quest. Only the engine-generated root `error.txt` is excluded, and it must remain a regular nonlinked file. All other added/deleted files invalidate identity.

Hash reads use a 64KiB buffer, file handles, fstat/lstat checks and O_NOFOLLOW when available. Caps:128MiB/file,256MiB/tree,5000 entries,32 directory levels,64KiB quest metadata. Directory enumeration is bounded too. Cached rechecks read directory names and strong file identities (device/inode/mode/link-count/size/nanosecond modification/change/birth times), not package bytes; missing strong identity fails closed. There is no persistent cross-operation trust cache. A new operation rehashes initial identity. Closed-game checks complement these filesystem checks; they do not claim an atomic OS lock against arbitrary external filesystem mutation.

## Primary packages and source

- [Official Windows2.1.4 runtime ZIP](https://gitlab.com/api/v4/projects/solarus-games%2Fsolarus/packages/generic/solarus/2.1.4/solarus-launcher-v2.1.4-windows-x64.zip): archiveSHA256 `11387b0e7d769c618fea5de09db8f502d6f421bc20ccdf578e78c9892c027a81`;102 files,86,662,804 expanded bytes.
- [Official DX1.12.3 quest](https://gitlab.com/solarus-games/games/zsdx/-/releases/v1.12.3/downloads/zsdx-v1.12.3.solarus): archiveSHA256 `1f7d78fbf538de819451f0c37f762b5baabc1ec2572e10f8e05dedb0579dc95a`;1143 files,41,677,322 expanded bytes. Metadata declares quest1.12.3, engine compatibility1.6 and write_dirzsdx.
- [Engine2.1.4 source](https://gitlab.com/solarus-games/solarus/-/tree/v2.1.4): MainLoop.cpp selects the final positional argument; QuestFiles.cpp selects the compiled engine root and quest metadata; MainApi.cpp exposes runtime `set_quest_write_dir`, which is why quest.dat alone is insufficient.
- [PhysFS Windows source](https://github.com/icculus/physfs/blob/release-3.2.0/src/physfs_platform_windows.c): `__PHYSFS_platformCalcUserDir` queries `GetUserProfileDirectoryW` using the current process token.
- [DX1.12.3 source](https://gitlab.com/solarus-games/games/zsdx/-/tree/v1.12.3): three saveN.dat slots. Reviewed source search found no `set_quest_write_dir` or `os.getenv` override in this quest.

Downloaded with OS-trusted HTTPS and statically extracted with archive path/link validation. No game/installer execution or personal save reads. The actual official package bound successfully with the final API: initial3.608s, cached recheck0.572s on this machine. These are observations, not performance guarantees.

## Validation

`node --test launcher/services/solarusSaveRoot.test.js launcher/services/solarusSaveIntegration.test.js`: **18 passed**. Covers original package identity, closed-game enforcement, current main manual/prelaunch argument derivation, bounded growth reads, cached checks doing no content rereads, EXE/DLL/quest mutations, unknown flags/CWD/GUI/browser failure, junctions, fixed filtering, real synthetic SaveData restore/settings preservation, mid-operation running/runtime changes, recipe removal and old-client rejection using the checked-in fixture (no historical git dependency).

Restore tests mock the native profile root into their isolated temporary fixture. They do not write the user's home. Actual-package static verification only hashes package contents and checks path metadata. The offline validator additionally checks the strict integrated schema and exact wave guard. **Not gameplay tested.** No additional platforms or shared runtime edits by this agent.

Final offline wave validation passed: `npx tsx scripts/catalog-waves/cloud-followup-D-solarus.validate.ts` (one guarded operation, no database access).
