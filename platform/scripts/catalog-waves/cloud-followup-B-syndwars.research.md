# SyndWarsFX Windows: integrated follow-up

Prepared **not applied; not gameplay tested**. One edition operation, `syndicate-wars/syndwarsfx`, guarded by the exact prior TR-B **set** fixes object (not null). Only `saves.win32` changes; the Linux profile and unrelated settings are preserved. The new descriptor contains the SHA256 of the actual official Windows ZIP's `swars/swars.exe` at 0.3.8.3283: `05b38dd34909b364b92afefa0c342018bb6151dacdbf2515912c831d9014a365`. Static PE header confirms x86. No game/installer executed.

## Binding contract

`{requires:"syndwars-root",path:{version:"0.3.8.3283",platform:"win32",executableSha256:"…"}}`, with mandatory filtered `files:["*.sav"]`.

`bindSyndwarsSaveRoot(rule, contextFor, {readRegistry})` returns null or `{directory,filter:{files:["*.sav"]},assertCurrent}`. `resolveSyndwarsSaveRoot(rule, context, {readRegistry})` is availability-only; never use it alone to authorize I/O. Fresh authoritative context is `{platform,executable,args,cwd,appData,gameClosed}` from nativeSaveLaunch. `args` excludes argv[0]; unknown arguments are not silently dropped. The current reviewed subset is empty/default args or the window/display/normal-gameplay switches listed in the module. Custom/debug/network arguments are excluded conservatively.

Production reader: `createSyndwarsRegistryReader({powershellExecutable})`; the integration supplies the trusted absolute system Windows PowerShell path. Tests can inject its execFileSync transport. A read returns `{hkcu,hklm,selected}`: a hive result is `missing` or `found:<ASCII bytes including NUL>:<sha256>`. HKLM is null when HKCU succeeded. Other result types throw; they are never converted to missing. Only success fingerprints are returned, not InstallPath contents.

Shared dispatcher receives `nativeSaveDependencies.readSyndwarsRegistry`. Bind once per operation, carry the exact binding through after-play, and use its filter/directory for local and cloud I/O. Forward assertCurrent through safety snapshots, staging and writes. The closed-game callback must run at boundaries, not merely once when opening the UI. The existing shared integration supplies these hooks; own edits are isolated helper/tests/wave/evidence.

## Source proof and bounded probe

Pinned source commit `a757bb32451ede0d2849b3e2308acb9ac4a8deb4`: `src/oswindws.c` queries HKCU then HKLM `Software\Syndicate Wars\CurrentVersion`, value `InstallPath`, REG_SZ. It is the query's **success**, not the path text, that chooses `%APPDATA%/Syndicate Wars/qdata/savegame`. Confirmed absence in both hives selects the actual cwd's `qdata/savegame`. `src/game_data.c` supplies that fallback and `src/game_save.c` writes `.sav` payloads. `bflibrary/include/bftypes.h` fixes `DISKPATH_SIZE` at **144**, not MAX_PATH. Source and released executable strings agree. Receipts and hashes are in companion JSON.

The fixed PowerShell script uses built-in Microsoft.Win32 Registry32, read-only OpenSubKey, and exactly GetValue/GetValueKind for InstallPath with DoNotExpandEnvironmentNames. It does not enumerate other keys or values. It accepts only REG_SZ and at most 143 printable ASCII bytes plus NUL, rejects embedded control/NUL/non-ASCII ambiguity, rereads the value/type to detect changes, and hashes it with built-in SHA256. Missing key/value is distinct from denied, wrong type, changed value or probe error. Access denial does not trigger a portable fallback. The original game may fall back on some errors; this binding deliberately fails closed.

No Add-Type compilation. Each boundary starts a fresh hidden, shell-free PowerShell process with **5-second timeout / 4 KiB output cap**. Registry results are not cached. The managed API materializes only the named registry value before validating its length; it has no preallocation-size argument. This is a bounded-time/output probe, not a claim of a 144-byte native allocation. On the real Windows smoke test both known locations were absent, portable mode was selected, and the optimized probe took **359 ms**. A process per boundary still adds latency; failures/timeouts abort the operation.

Executable content is hashed once per binding (64 MiB cap). Each boundary checks bigint device/inode/size/mtime/ctime/birthtime identity and ancestor identity/type; changed or weak identity fails. Save roots may be missing before a fresh restore, but all existing ancestors must be ordinary local directories. Newly created directories are checked for junction/symlink redirection. Registry choice/value changes, actual argv/cwd changes and game-start state invalidate the binding. Roaming paths that would exceed the game's buffer or require an ambiguous ANSI code page are rejected. Only `.sav` files transfer; keys/config/replays stay local.

## Validation and remaining scope

**18 focused tests pass**: 15 helper/transport cases and 3 shared createSaveOperations + real SaveData lifecycle cases. Tests cover portable versus roaming selection despite stale alternate folders, HKCU precedence, HKLM fallback, denial/invalid/timeout behavior, hash caching, junctions, missing save directories, restore-boundary changes, preserving unrelated files/other root, and refusing to recapture a changed root after play. Native probe was read-only; no test writes the real registry.

Run `node --test launcher/services/syndwarsSaveRoot.test.js launcher/services/syndwarsSaveIntegration.test.js`. Offline guard/schema validation: from platform, `npx --no-install tsx scripts/catalog-waves/cloud-followup-B-syndwars.validate.ts`.

Original macOS Syndicate Wars is still a different DOSBox wrapper: this native Windows selector cannot establish its writable DOS mount. Julius's actual macOS DMG was separately inspected; see `cloud-followup-B-julius-mac.research.*`. The frozen Julius module was not changed in this pass.

Final integration evidence supplied by the parent: **50 tests passed across all three adapter suites**, plus **3 SyndWars integration tests passed**; source schemas validated. These are parent-reported broader checks, separate from the 18 focused checks run here. The combined batch is planned for **8 updates**; this receipt covers its one SyndWars edition operation and does not claim the batch was applied. Work is complete for this pass; no further macOS investigation or frozen Julius changes.
