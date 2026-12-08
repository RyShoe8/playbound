# Julius follow-up: integrated, prepared for review

Own changes: `launcher/services/juliusSaveRoot.js`, its test, and these `cloud-followup-B-julius*` artifacts only. No shared routing/schema edits, database writes, pending changes or commits. No game or installer executed. Not gameplay tested.

The wave follows the applied TR-B `caesar-3/julius` operation and guards the live dotted `{saves:false}` fixes value, verified in the prior authenticated readback. Windows/Linux selectors contain actual SHA256 values from official v1.8.0 release ZIP executables. Darwin is enabled only for direct, verified `Contents/MacOS/julius` launches; raw `.app` entries remain blocked. Old launchers resolve the unfamiliar capability to null.

## Exact integration contract

Selector: `path.directory = {requires:"julius-root",path:{version:"1.8.0",platform:"win32"|"linux"|"darwin",executableSha256:"…"}}`, with `path.files = ["*.sav"]`.

Exports from `juliusSaveRoot.js`:

- `CAPABILITY = "julius-root"`.
- `resolveJuliusSaveRoot(rule, context)` returns a directory or null. Useful for display/availability; **not sufficient authorization for I/O**.
- `bindJuliusSaveRoot(rule, contextFor)` returns null or immutable `{directory,filter:{files:["*.sav"]},assertCurrent}`. Obtain a new binding per operation. Use the binding's exact directory/filter for snapshot, upload, download, restore and safety snapshots. Thread `assertCurrent` through actual SaveData/CloudSaves before and after staging and before writes. Do not silently fall back to legacy saves when this gate fails.

`contextFor()` supplies fresh authoritative `platform, executable, args, cwd, gameClosed` plus `appData` on Windows/Darwin (native Application Support on Darwin) or `home, xdgDataHome` on Linux. Args exclude argv[0]. Use actual launch inputs or the same resolved manual-launch inputs used by GameLauncher; never invent an empty args array or use the launcher's cwd. Inputs are values, not environment reads. Set gameClosed true only after the operation's process/lifecycle guard succeeds; continue checking active launches at each boundary under the existing serialized save-operation lock. Automatic after-play work must retain the launch's inputs. The helper does not discover processes itself.

The selector directly enforces native platform/build identity (including rejecting `.exe` on Linux); it is not an unguarded Linux path selector. Do not nest unsupported gate shapes. Shared schema must validate the exact rule keys, fixed version, platform and lowercase SHA256; shared routing must pass the matching platform rule to the binding.

## Selection and safety

Pinned Julius startup tries the last positional data argument first (failure ends startup), otherwise actual cwd, SDL base path, then the saved folder preference. On the reviewed Windows/Linux ZIP builds SDL base is the executable directory. The resolver accepts the known display switches and rejects unsupported/malformed arguments. It never picks the first existing directory.

A root needs an English or Russian language-file pair with source-defined length bounds. Assets are checked with bounded reads and fingerprints, not merely marker existence. Ambiguous earlier roots with incomplete assets or `julius.ini` fail closed instead of assuming their localization cannot load. Preferences use SDL's `bvschaik/julius/data_dir.txt`, read through a no-follow handle with pre/open/post identity checks; max 999 bytes, strict UTF-8, absolute local path, no newline trimming. Relative preferences and localized-only installations remain conservative exclusions. Symlink/junction traversal is rejected. Reads and directory enumeration are bounded. Root/path preference changes, dependency removal, game-start state or launch-input changes invalidate the binding.

The binary is SHA256-checked **once per binding**. Boundary checks use bigint device/inode/size/mtime/ctime/birthtime identity and recheck ancestor identities/types; any change fails instead of refreshing trust. Zero/unknown inode identity is rejected. Marker/preference bytes remain rechecked. This avoids hashing the executable repeatedly during a restore. The existing closed-game guard is still essential; these checks are not an operating-system-wide write lock against unrelated processes.

`*.sav` carries city/campaign save files. `c3.inf`, Julius settings, assets and preference files stay local. A missing save is restorable once the required Caesar assets are installed; a missing asset installation is intentionally not a valid restore destination.

## Evidence and validation

Companion JSON records exact official ZIP executable hashes and source receipts at Julius v1.8.0 commit `127b5ddb4a80d6fc6b11b19fe8d8c22db2459c78`: arguments, startup, preferences, file manager, game initialization and language-size validation. Both release executables statically contain `Loading game from user pref`, confirming that the optional folder-dialog branch was built. Binary strings are not gameplay acceptance.

Run `node --test launcher/services/juliusSaveRoot.test.js`: **22 passing tests**. Includes real SaveData filtered roundtrip, restore rejection when an asset disappears at a boundary, preference replacement race, oversized files, junctions, root precedence, runtime/lifecycle/argument rejection, cache-read count, same-content executable replacement and weak identity rejection. Shared main/saveOperations/saveLocations/schema integration is now present. Independently reran the 22 helper tests plus 3 Julius lifecycle integration tests: **25 passed, zero failed/skipped**. These cover preserving the prelaunch binding rather than recapturing a different root after play. The follow-up strict schema validator passed for the one save-only operation. Production application and physical engine acceptance remain outstanding.

## Remaining Syndicate Wars work

SyndWarsFX Windows 0.3.8.3283 is now precisely characterized, not unreviewed: pinned `src/oswindws.c` and the actual release ZIP's executable agree on HKCU then HKLM `Software\Syndicate Wars\CurrentVersion`, value `InstallPath`, REG_SZ. Success selects `%APPDATA%/Syndicate Wars/qdata/savegame`; failure falls back to actual cwd plus `qdata/savegame`. Registry value content is used to locate game data, but the **success/failure** determines the save root. The executable is 32-bit, so the relevant Windows registry view must match the process. Access failures must not be mistaken for confirmed absence by the launcher. A safe reusable selector needs an authoritative registry read result, actual cwd, and checks at restore boundaries. Directory-existence guessing is unsafe when both old roots remain. This is outside the allowed Julius-only runtime edit scope; the Windows false override remains.

Original macOS Syndicate Wars uses a DOSBox-mounted game root, not the native source-port preference root. [PCGamingWiki](https://www.pcgamingwiki.com/wiki/Syndicate_Wars) documents the mounted-root distinction but does not identify the current GOG package's writable host mount. No current installed macOS wrapper/config is present in the supplied evidence. Required input is the actual DOSBox configuration/autoexec and any wrapper write redirection, with trusted launched executable/cwd. A generic verified DOS-mount binding can then select only `QDATA/SAVEGAME/*.sav`; copying guessed `.app/Contents/Resources` or native SyndWarsFX folders would target the wrong engine. The macOS false override remains.

Julius macOS also remains excluded here: [SDL's primary contract](https://wiki.libsdl.org/SDL2/SDL_GetBasePath) uses bundle Resources by default, with Info.plist overrides. Windows/Linux executable-directory logic cannot be reused blindly. Review the shipped DMG executable, Info.plist and SDL bundle behavior before adding its hash/route. AppImage, Flatpak and rebuilt binaries are not covered by ZIP hashes.

## Final Darwin extension

Darwin additionally requires `infoPlistSha256` and `sdlSha256`, absent on Windows/Linux rules. Actual bundle executable, Info.plist and SDL 2.32.8 bytes are pinned in the wave. Both architecture slices of Julius and its shipped mixer load `Versions/A/SDL2` directly, bypassing framework aliases. The binding validates the `.app/Contents/MacOS/julius` layout, uses Contents/Resources as SDL base, and reads the preference under authoritative native Application Support. Each dependency is hashed once per binding and checked by strong identity at boundaries.

No launcher behavior or entry rewrite was introduced; raw `.app` selection fails closed. Users must Locate the inner executable for this narrow route. Windows/Linux policies and existing guards were preserved exactly. The old normalizer proposal/export was removed.

Final independently run checks: **37 passed** (32 helper + 5 shared integration/runtime), zero failures/skips; strict schema passed for the one edition operation. Parent reports **1,295 full-suite tests passed**, with Darwin included in the rebuilt **8-operation batch**. No DB application or physical gameplay acceptance is claimed. No further source changes after validation. The earlier Windows/Linux-only validation and deferral descriptions above are historical; this final extension supersedes them for the direct-inner route.
