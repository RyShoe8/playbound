# BioCrisis1.2 effective save binding

Isolated module and22tests complete. The wave remains **deferred** until parent integration, shared-hook tests and launcher release. Existing live saves:false is the exact expected guard. No shared files, user config, DB or pending wave changed.

## Stable integration API

`bindBioCrisisSaveRoot({ requires: "bio-crisis-save-root" }, contextFor)` returns null or `{ directory, filter, assertCurrent, identity, fingerprint }`. The synchronous callback must return authoritative current `{ platform, executable, cwd, args, gameClosed }`. Only win32, empty args and gameClosed===true are accepted. Fetch live closed state, not a captured true. `assertCurrent()` calls this callback on every boundary and never returns a Promise. Binary hash is checked once at binding; later checks use strong file identity/size/mtime/ctime and full ancestor checks. Config reads remain bounded and fingerprinted.

## Source and actual executable proof

Executable SHA256 `0d8d9e2059934aadff0ff4556764a4a3a22bdd7ceddd41382a29b5714733b42a`,2052096bytes. Adjacent PDB has the wrong GUID/age and was rejected. Proof uses direct disassembly of this executable, not that PDB. Full addresses and source-line receipts are in research.json. No personal save contents were used.

- 0x4031d0: Actual config discovery: adjacent executable/config.ini via binary directory at 0x403230, checks readability with fopen; fallback table at 0x569010 contains ./config.ini, config.ini, ../config.ini, ../../config.ini. These are actual cwd-relative candidates.
- 0x403330: Actual config load initializes Assets from plat_exe_dir via calls0x40336a/0x403376, clears explicit Save at0x40337d; reads [Assets] Path at0x40362e..0x403639 and [Save] Path at0x4036d5..0x4036e0. Both call path-is-absolute0x4029c0 and anchor relative strings to the same executable-directory buffer. Calls SetAsset0x4130d0/SetSave0x413190.
- 0x403d40: Actual ReadValue: fgets bound0x400, leading/trailing whitespace trim, full-line ;/# comments, exact strcmp of section/key, first matching value. Values are literal ANSI bytes. Resolver accepts ASCII subset and rejects duplicate/ambiguous keys rather than emulating ambiguous first-match edits.
- 0x412f90: Actual GetSaveRoot checks explicit save buffer0xcc2460; else effective assets0xcc2268; builds %s%cSAVE%c using backslash. No selected default is based on config directory or cwd.
- 0x4029c0: Absolute classification recognizes forward-slash root, UNC and drive+slash. Resolver deliberately accepts only unambiguous host-local fully rooted paths; UNC/device/drive-relative/root-relative/parent traversal/non-ASCII forms fail closed.
- 0x419324;0x41932a;0x4f7355;0x4f735b: Slot save code obtains actual GetSaveRoot then formats %ssavedat%d.dat (string0x529234); index incremented. Slot scan0x4f1300..0x4f1331 starts1 and compares100.
- 0x4d42b9;0x4d42bf;0x4d42d5: Battle persistence obtains same GetSaveRoot and formats %ssbattle.dat (string0x54db2c), then ensures save root and writes126-byte score payload.
- 0x4ddb07;0x4ddb0d;0x4ddb23: Completion persistence obtains same GetSaveRoot and formats %sclears.dat (string0x55261c), then ensures root and writes8-byte completion payload.

Sources: [1](https://www.moddb.com/mods/resident-evil-bio-crisis/downloads/bio-crisis), [2](https://github.com/ecruells/resident-evil-pc-decomp/blob/01730553e0a6430048f9043a5fe3a3de28654208/src/system/ConfigFile.cpp), [3](https://github.com/ecruells/resident-evil-pc-decomp/blob/01730553e0a6430048f9043a5fe3a3de28654208/src/system/AssetPath.cpp).

## Parent integration checklist

- Import isolated module in parent-owned resolver and call bind with authoritative current launch state. Use ctx.bioCrisisSaveBinding only if bound to that same state.
- Add exact strict descriptor shape to schema and saveLocations; use binding.directory and binding.filter, never catalog-supplied broadened files.
- Add requires bio-crisis-save-root to generic ownership-required selector list; missing assertCurrent must fail closed.
- Propagate callback to SaveData/CloudSaves and every live mutation/root-check boundary. Retain the prelaunch binding across the game session. Closed-state revalidation refreshes only the same winning config and effective Assets/Save roots; never recapture a redirected root after exit.
- Do not enable deferred wave before shared integration tests and released client. Existing clients ignore unknown directory descriptor and select no path.

## Limits

- Only pinned1.2 executable, Windows and explicit empty args. Newer binaries must be reviewed separately.
- Bounded ASCII config subset:256KiB,512lines,1022bytes/line; paths capped below executable ANSI buffers; duplicate sections/keys, aliases, malformed syntax, non-ASCII, UNC/device/drive-relative paths and parent traversal refused.
- No migration, directory/config creation or user-config output. Missing configs use verified default and appearance of any consulted higher-priority candidate invalidates binding.
- Player counters in config.ini remain local; no preference/auth export.
- Stat identity revalidation is bounded and does not defend against malicious kernel/admin metadata spoofing. Not gameplay tested.

## Tests

22/22 passed. Covers executable pin; adjacent/cwd/parent precedence; absent-config appearance; relative and absolute Assets/Save overrides; malformed/duplicate configs; path aliases; executable/config/directory replacement; symlink roots; read-time rewrite and fd closure; live closed-state/context changes; no repeated executable reads; and real SaveData restore/safety undo. Source/static and synthetic verified, **not gameplay tested**.

Retained-binding correction: ordinary display/input/Player-counter changes and stable same-root atomic config replacement are accepted after close. Bounded reads still reject mid-read mutation. Assets/Save root changes and newly winning config candidates are rejected, even when the new candidate happens to resolve to the same save root. Fingerprints exclude unrelated config bytes/stat changes. No API change or extra refresh call is needed.

## SaveOperations integration validation

`node --test launcher/services/bioCrisisSaveIntegration.test.js launcher/services/bioCrisisSaveRoot.test.js`: **26/26 passed**, including four integration cases through the actual native dispatcher, location selector, SaveOperations and SaveData. Prelaunch binding is retained after atomic settings/counter-only exit rewrite; restore/undo preserve local config. Assets/Save redirection after capture and a root change immediately before restore mutation both fail closed. VM injection is restricted to the digest of invented fixture bytes; production has no bypass. Tests remain source/synthetic verification, not gameplay testing. The wave reader accepts its deferred or promoted filename, requiring exactly one canonical file.
