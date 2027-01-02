# Per-game launch fixes live in the catalog

A game's launch fixes are catalog data, not launcher code. The launcher reads
`launcherInstall.fixes` (and an edition's `installConfig.playbound_installer.fixes`,
layered over the game's) and applies it with a fixed set of actions in
[`launcher/services/launchFixes/catalogFixes.js`](../launcher/services/launchFixes/catalogFixes.js).
Changing a fix is a catalog edit; it needs no launcher release or code signing.

**New per-game fixes go in the game's catalog entry.** Add them in the admin
panel (game editor → Launch fixes, or the edition's recipe JSON), or through a
reviewed catalog wave. Add launcher code only for a new *kind* of fix, as a
generic action or writer that any game can name.

## Shape

The schema is [`platform/src/lib/launchFixes.ts`](../platform/src/lib/launchFixes.ts).
Every key is optional.

| Key | What it does | Example |
| --- | --- | --- |
| `gogDosBox` | For a reviewed Windows GOG product, use the installed primary DOSBox task’s matching base and single-player configs. Requires a matching product ID and an unmodified official launch with no arguments. No settings are written. | `true` |
| `amigaKickstart` | Prompt once for a player-supplied A500 ROM before launching a PUAE disk. Use `"aros"` to remove the requirement on an edition. | `"1.3"` |
| `requiresSteam` | Check for the Steam desktop app before a separate download, globally or by platform | `{ "win32": true }` |
| `sourceSdk2013Mod` | Locate a mod in Steam’s main sourcemods folder on Windows or Linux. Check its client, gameinfo and installed Source SDK Base 2013 Multiplayer previous2021 branch. Launch through Steam and choose a server in the game. Requires the updated launcher. An edition can disable this with `false`. | `"pf2"` |
| `exeHint` | Which binary to pick at install, once or per platform | `{ "win32": "Game.exe" }` |
| `extraExePaths` | Extra places to find an existing install | `["%ProgramFiles(x86)%\\7kaa\\7kaa.exe"]` |
| `javaClasspath` | Identify an original-media port after publisher setup and start its reviewed Java entry point | See [prepared Java editions](#prepared-java-editions) |
| `storeFolderNames` | Extra store folder names to search (GOG "Collection" folders) | `["fearplatinumcollection"]` |
| `preferExe` | Switch to a better binary in the install folder | `[{ "names": ["daemon.exe"], "pattern": "daemon" }]` |
| `args` | Add or strip launch arguments | `[{ "add": ["-x"], "unlessPresent": "-x" }]` |
| `env` | Environment variables for the game process | `[{ "name": "__COMPAT_LAYER", "value": "HighDpiAware", "platforms": ["win32"] }]` |
| `window` | Maximize or resize the game window after start (Windows) | `{ "resize": { "processName": "Game", "width": 1280, "height": 720 } }` |
| `configs` | Run a config writer before launch | `[{ "writer": "json-merge", "path": "%LOCALAPPDATA%/Game/settings.json", "params": { "set": { "fullscreen": true } } }]` |
| `modsDir` | Where the game's mods go | `"%APPDATA%/OpenTTD"` |
| `startScript` | Start the game through the publisher's own `.vbs` beside the program, for a mod whose script updates it and passes its folders. Windows only. Also stops another edition's program with the same name from counting as this install. Needs the updated launcher. | `"launch_coop.vbs"` |
| `installWaitMinutes` | How long to wait for a publisher's setup that downloads the game after it closes (default 10, at most 240). Needs the updated launcher. | `180` |
| `uninstallSettleMs` | Wait after the vendor uninstaller before cleaning up | `4000` |
| `requiredFiles` | A file the player must bring (PlayBound can't ship it): checked before launch, installed from Downloads or a picked file into `dest`, else the launcher opens `pageUrl` | `[{ "id": "galleanAssetPack", "label": "Gallean asset pack", "fileName": "\\.galleanpack$", "downloadName": "galleanpack.*\\.zip$", "dest": "%LOCALAPPDATA%/Gallean/Assets", "pageUrl": "https://…" }]` |

`exeHint` holds file names separated by `|`, never a regular expression:
write `solarus-run.exe`, not `solarus-run\.exe` or `^solarus-run\.exe$`. The
launcher reads a pattern as the name it means, but older launchers cannot.

### Steam before installation

The launcher checks for Steam automatically when the selected install URL opens
a Steam app, or when the recipe lists required Steam components. A Steam app ID
used only for library detection does not trigger the check. SteamCMD
does not require the desktop client.

For a separate installer that still depends on Steam, open **Launch fixes** in
the game editor and select the affected platforms under **Require Steam for a
separate download**. Clear the boxes to remove that requirement. An edition can
set `"requiresSteam": false` in its own fixes to override the game setting.
Actual Steam destinations and required components still trigger the check.

On an edition that copies the player's own game (`locate-then-zip`), the same
setting also keeps a copy made from a Steam library running as that Steam game:
the launcher writes `steam_appid.txt` beside the copied program and starts Steam
first. Without it the game can restart itself as the unmodded Steam copy.

For a required SDK, use **Required Steam components** (for example,
`218 | Source SDK Base 2007`). The launcher waits for the component before
downloading the game. The player can install Steam or create an account, then
choose Install again after signing in. Existing installations and settings are
unchanged.

Run `node launcher/scripts/audit-steam-installs.js` to list the affected bundled
game recipes, or pass a saved `/api/launcher/catalog` JSON file as the final
argument to check a catalog snapshot. This reads game recipes only. Check
separate edition destinations in the edition editor. Ship the launcher with
this capability before relying on the new field.

### How the Add to Library scan finds a game

In order: `knownExePaths` and `extraExePaths`; the Steam manifest for the
game's Steam app id; a folder named for the game in a store or game root;
`/Applications` on macOS; PlayBound's games folder; the Windows uninstall
registry; product folders and Start menu shortcuts named for the game; and
last the stores' own install records (Steam and Epic manifests, GOG registry
keys and `goggame-*.info`, EA). Folder and store matches compare the title
without case, punctuation or a leading "The", plus the game's `registryTitles`
and `storeFolderNames`. When a store calls the game something else, add that
name there rather than launcher code. An exe name (`exeHint`, `knownExePaths`
or `extraExePaths`) makes every step more reliable.

Rules in `preferExe`, `args`, `env` and `configs` take `platforms`
(`win32`, `darwin`, `linux`) and `editions` filters.

Path tokens: `%APPDATA%`, `%LOCALAPPDATA%`, `%DOCUMENTS%`, `%USERPROFILE%`,
`%ProgramFiles%`, `%ProgramFiles(x86)%`, `{exeDir}`, `{installDir}`, `{steamLibrary}`.

Writers (`configs[].writer`): `seed-file`, `copy-file` (keeps a copy of
one install-folder file at another, `params.from`), `json-merge`, `text-line` (one
line in a mod list; `whilePlaying` removes it when the game closes), `openbor-cfg`,
`openbor-pak-replace`, and four named writers for logic that reads the game's
own state (`openciv3-display`, `unknown-horizons-display`, `outrun-window-size`,
`renegade-x-prepare`).

Catalog keys must match `^[A-Za-z][A-Za-z0-9_]*$` (the catalog wave refuses
others), which is why `env` is a list rather than a map.

## Compatibility presets

`fixes.compatibility` accepts `preferredRunners`, an ordered list of `proton`,
`wine`, `crossover`, or `whisky`. It can be platform-specific, for example
`{ "darwin": { "preferredRunners": ["crossover", "wine"] } }`. This selects
an already-installed runtime. Missing preferred runtimes fall back to normal
runtime selection; an explicit player runtime choice takes precedence.
Combine this with platform-filtered `env` and `args` for a tested Mac preset.
Recipe environment variables survive Wine/Proton launch; the launcher still
owns the isolated prefix path. Removing the preset restores default selection.
Do not advertise a game as Mac-tested until it has been played on a Mac.

## Optional tweaks (widescreen, higher frame rate)

`fixes.options` lists up to six switches the player can turn on from the game
or edition page. Each has an `id` (key-rule name), a `label`, a one-line
`description`, an optional `kind` (`widescreen`, `framerate`, `display`,
`other`), the config rules to run while it is on (`whenOn`) and, where the game
keeps the setting, the rules that put it back (`whenOff`, run once on the next
launch after the player switches it off). Platform and edition filters work as
on any rule. Set `onlineSafe: false` when the tweak can upset online play, such
as a frame rate the netcode is tied to; the page then says to turn it off for
online games.

```json
"options": [{
  "id": "widescreen",
  "label": "Widescreen",
  "description": "Uses your screen's shape instead of stretching 4:3.",
  "kind": "widescreen",
  "whenOn":  [{ "writer": "ini-set", "path": "{installDir}/game.ini", "params": { "section": "Display", "set": { "Widescreen": 1 } } }],
  "whenOff": [{ "writer": "ini-set", "path": "{installDir}/game.ini", "params": { "section": "Display", "set": { "Widescreen": 0 } } }]
}]
```

Tweaks may only use the `ini-set` and `json-merge` writers: they change
settings the game itself reads. Nothing is downloaded and no executable or DLL
is touched, so a tweak cannot trip anti-cheat or redistribute someone else's
patch. Community widescreen/FPS fixes that ship DLLs or ASI plugins are out of
scope until each one's licence and anti-cheat exposure has been checked.
Every tweak is off by default; only add one after playing the game with it on.

`ini-set` params: `{ section?, set: { Key: value }, createIfMissing? }`. Other
lines are kept, keys match case-insensitively, a missing key is added at the
end of its section, and a missing file is left alone unless `createIfMissing`.

## Optional graphics enhancements

`fixes.graphics` names a tested wrapper, API and executable architecture. For
example, `{ "win32": { "wrapper": "dgvoodoo", "api": "directdraw", "arch": "x86" } }`
or `{ "linux": { "wrapper": "dxvk", "api": "d3d9", "arch": "x86" } }`.
The launcher shows an optional enable/disable control on game and edition pages.
Game preferences are inherited by editions unless the player overrides them.
Changes apply on the next launch; removing the catalog recipe also removes the
wrapper on the next launch, including from cached offline recipes after refresh.

dgVoodoo uses the bundled x86 DirectDraw/D3D8/D3D9 components on Windows. DXVK
3.2 is pinned to the official release and its SHA-256 digest, downloaded once,
and reused offline for Linux/Wine. It supports D3D8/9/10/11 with both x86 and
x64 binaries. Architecture mismatches stop the optional setup with guidance.
The game needs a Vulkan-capable driver meeting DXVK's requirements; do not
enable a catalog preset until it has been played with that wrapper and platform.
Do not offer DLL wrappers for games whose anti-cheat disallows them.

The launcher does not replace game-supplied DLLs or custom wrapper DLLs. It
records the hashes of its own files and only removes unchanged files. Player
edits survive disabling. DXVK DLL overrides apply only to the launched process;
no Wine registry or global Windows COM changes are made by this feature.
No new per-game support claims are implied by adding this capability.

## Hardware defaults

The `hardware-defaults` config writer creates a **missing** settings file. It
never edits an existing file, including malformed settings. Specify one `path`
and `params: { format: "json" | "ini" | "xml", profiles: [...] }`. Each profile has a
`label`, `values`, and optional `minRamMB`, `minVramMB`, `dedicatedGpu`, and
`integratedGpu` gates. The two GPU gates cannot both be true.
The first matching profile wins, so order tested profiles from most demanding
to least. Unknown memory does not meet a memory gate; integrated or virtual
GPUs do not meet `dedicatedGpu`. `integratedGpu` requires a known physical
integrated primary GPU; unknown and virtual GPUs do not qualify. A profile
with no gates is an explicit fallback. Integrated-only recipes require a
launcher containing this gate before catalog activation.

For JSON, `values` is the settings object. For INI, it maps section names to
key/value objects. Settings keys must meet the catalog's key rules. For example:
`{ "writer": "hardware-defaults", "path": "{installDir}/settings.json", "params": { "format": "json", "profiles": [{ "label": "Balanced", "minRamMB": 8192, "values": { "quality": "medium" } }] } }`.
Use only configuration keys, paths and thresholds tested with that game.
For XML, supply `xmlRoot` and optional `xmlAttributes` for the root element.
Each `values` entry names a child element containing scalar attributes, for example
`{ "Video": { "width": 1280, "fullscreen": false } }`. Names start with a letter
and contain only letters, digits and underscores (maximum 80 characters);
`xmlns` is excluded. Up to 100 children and 100 attributes per element are allowed.
Values are escaped, with invalid XML characters rejected. Raw XML, nested elements,
DTDs and external entities are not supported. XML recipes require a launcher
containing this writer before activation; adding the capability does not activate
an untested game preset.
The detail page explains the selected starting profile. Removing a recipe
stops creating defaults; existing player settings remain untouched.

## Remaining specialized workflows

Fixes that are whole workflows rather than settings: Daggerfall data setup,
Dune Legacy PAK download, MrBoom on RetroArch, TES3MP's local server,
FlightGear add-ons, Arma CWR, GoldenEye Source's Steam handoff, Wolfenstein ET
repair, GMDX, Visual Pinball tables, YSoccer's online build, Tes Arena's DOS
binary, Freedoom's IWAD choice, Unvanquished's updater arguments and the
Solarus quest path. Controller bindings and multiplayer connect handling still
have their own registries. Save locations now support catalog recipes below;
only dynamic lookups and unpublished records retain the legacy registry.

## Catalog save locations

Filtered recipes use `path: { directory, files, xml?, notice? }`. `files`
contains relative patterns (`*` matches one path segment; `**/` matches nested
directories). Only matching files are snapshotted and replaced on restore;
unrelated logs, assets and preferences remain in place. Links are not followed.
Optional XML rules name one file, an element and attributes with replacement
values. They run on copies, reject malformed XML/DTDs, and never edit the live
source during backup. Restore validates and stages the selected files before
moving current saves, with rollback and the usual safety snapshot.

The directory-object format deliberately has no `parents` property: launchers
without filtering support resolve it to no path, rather than copying sensitive
files without filtering. `%SAVEDGAMES%` resolves the Windows per-user Saved Games
folder including its registry redirection. The three initial filtered recipes
are source-confirmed **community rollouts**, not claims of completed gameplay
testing. The user authorized this rollout on 2026-12-04; synthetic restore tests
and reporting remain required. SuperTuxKart restores reset saved game sign-ins,
as explained by the catalog's player-facing notice. A signed desktop build is
the publication step; unsigned development builds must not enter the updater.

Linux save recipes can use `%XDG_DATA_HOME%` with the XDG-default capable
launcher. It honors the configured absolute directory even before it exists,
and otherwise uses `$HOME/.local/share`. Relative values fail closed. Do not
activate recipes relying on that default until compatible clients are available.
The prepared openSEEK Linux rule uses the unfused LÖVE `love/openseek` subfolder;
its Windows and macOS fused bundles use different roots.

Linux save recipes can also use `%XDG_CONFIG_HOME%` with the config-root-capable
launcher. It reads the absolute `XDG_CONFIG_HOME` environment override (or the
injected `xdgConfigHome` context), defaulting to `$HOME/.config` only when unset
or empty. An override wins before directories exist; invalid/relative overrides
fail closed even when `fallbackPath` exists. These rules also apply inside a
filtered rule's `directory`. The prepared Stardew Valley Linux profile in
`scripts/catalog-waves/reliability-saves-wave-B-xdg-config.deferred.json` under `platform/` is a
source-reviewed draft, not gameplay-tested or activated. Release this capability
in a signed launcher before promoting the recipe to the pending catalog wave.
Proton and sandbox-specific roots need separate evidence and recipes.

The complete catalog audit is in `cloud-save-rollout-inventory.json`. It includes
external games, edition inheritance and existing legacy exclusions. Pending
entries require their own source/path analysis; never infer a save path from a
similar title or label server-stored progress as locally backed up.

Save operations report failures through the existing launcher telemetry queue
and Admin auto-bugs. Reports include game/edition, launcher and OS versions,
operation, archive/extract/restore stage when known, duration, HTTP or filesystem
error category, and a fingerprint of the effective save recipe. The support
reference shown to the player also appears in local logs and telemetry. Repeated
failures group by stable error text rather than creating a bug per reference.
Automatic after-play backups use the same reporting. Successful status polling
is silent; mutations, conflicts and no-save outcomes have separate telemetry.
No save contents, raw exception messages, local paths or signed URLs are sent.
Unreadable local saves and malformed cloud lists abort the sync check instead of
being treated as empty. Reporting failure cannot block save recovery. This
requires the launcher build containing the reporting changes; older clients do
not retroactively gain these diagnostics.

Save mutations (manual snapshots, restores, uploads, downloads and after-play
snapshots) share a per-game reservation across editions. They refuse to run
while PlayBound is starting or tracking that game, and launching waits for the
player to retry after an in-progress save operation completes. Read-only save
lists remain available. Reservations are released on success and failure.
Expected refusals report `SAVE_GAME_RUNNING` or `SAVE_OPERATION_BUSY` as a
`save_operation` with outcome `blocked`, with an actionable message and support
reference; they do not create automatic crash bugs. This protects PlayBound's
tracked sessions, not games started independently outside the launcher.

Research for additional games is tracked in
[`cloud-save-candidates.json`](cloud-save-candidates.json). This file is not
loaded by the launcher or deployment workflow. Check each entry's `status`:
the file contains both prepared recipes and completed catalog rollouts, with
source references and validation limitations. A `verified` string describing
source review and synthetic tests is not proof of gameplay restoration. Under
the authorized community rollout, a scoped recipe can ship after source review,
synthetic backup/restore checks and error reporting; its notice must disclose
material exclusions. Keep unverified roots and mixed settings/progress files
out of active recipes. Do not advertise prepared entries as supported games.

`catalog-configured` means the production recipe was applied and its public
endpoint checked. It does not mean every installed launcher understands that
recipe, or that the game was played and restored. Record client release gates
separately, and never replace legacy working rules with unsupported selectors
before compatible clients are available. The rollout inventory counts games;
edition opt-outs and platform restrictions still apply to each game.

`fixes.saves` declares a verified save location once or per platform, e.g.
`{ "win32": { "path": "{installDir}/saves", "verified": "Played, saved and restored on a fresh Windows install" } }`.
Use `false` to disable saves for a platform or the whole game. Edition overrides
use the same merge rules as other fixes. New entries using already-distributed
capabilities need no launcher release. New selectors or file transforms require
a compatible launcher; they must fail closed on older versions.
Existing legacy locations remain the fallback only when `saves` is absent.
The 21 migrated published-game locations are listed in
`launcher/services/saveLocations.migrated.json` for tests and the packaging
guard only. They have no hardcoded runtime fallback: clearing them in the
catalog stops their use. Packaging refuses a catalog missing their save field;
set `saves: false` for an explicit rollback. Dynamic version-directory lookup
and older entries not present in the public launcher catalog remain in the
legacy registry until their catalog records can be verified.

### Scoreboard backups

Deploy the platform before shipping a launcher that requests `worldPicker=9`.
Picker v9 supports the Windows BLUE REVOLVER 0.51 demo from itch.io upload
`102019`. The catalog selects `picked-world` for this release only. The
installer and catalog endpoints omit this save rule for older clients.
An explicit `fixes.saves: false` disables the rule.

The user links `blue-revolver-v05/save.lua` through the native picker.
The launcher reads the five high scores and the optional displaced sixth
row. It stores only initials, numeric scores and two clear flags as JSON.
It never executes the file or uploads preferences and replays. Recovery
rechecks the values and writes a new `Recovered-scores.txt` in a separate
directory. With the demo closed, keep a copy of the original before
copying the recovered text to `save.lua`. Test that the demo displays the
same scores after restarting before claiming in-game verification.

#### RetroDNA 1942

Picker v9 also handles the [RetroDNA 1.0.4 ADF](https://retrodnagames.itch.io/amiga-1942)
from upload `20487995` on Windows, macOS and Linux. Only the floppy release
qualifies. Set a high score, select **END** after entering your name,
close the emulator and choose the writable disk in Cloud Saves. Letting
the initials screen time out can leave the score in memory only.
A disk with factory scores cannot replace a cloud backup, even when
the emulator redirects writes elsewhere.

The launcher checks the disk size and SHA-256 of all bytes outside the
145-byte table at offset 5632. The five numeric scores must agree with the
display rows. Only score, name and stage are stored. The disk, emulator
settings, redirected writes and emulator save states stay out of the backup.
For recovery, select another matching local disk and a destination. Launch
the new `Recovered.adf` to check the scores. Keep the original disk and
link the recovered copy if you continue playing from it.

The Linux PUAE smoke test used a local test leaderboard with lowered scores.
The game wrote a 2,400-point run after confirming **END**. Recovery through
the launcher with mock cloud storage produced a byte-identical disk, and
PUAE showed the same five rows on reboot. No game files are test fixtures
in the repository.

### Check native save candidates before rollout

Use [the local checker](../launcher/scripts/check-native-saves.js) on a disposable, game-specific profile. Pick a small folder containing the candidate saves and a separate empty folder for the readings. Keep both private. Repeat for each game build, edition, operating system and store. Close the game before every reading.

When controls live outside the save folder, pass the path to one small settings file as the last argument on **every** reading. For example, use `node launcher/scripts/check-native-saves.js baseline "<profile>" "<evidence>" "<config>/settings.ini"`. Change a binding once. The file must stay unchanged through both progress readings. For the clean, restored and reopened readings, use the second profile’s own settings file. Only hashes of this file and its path go into the local evidence folder. The settings file is never copied. If the game only stores preferences in the registry, this check does not verify them.

1. Start a fresh profile. Run `node launcher/scripts/check-native-saves.js baseline "<profile>" "<evidence>"`.
2. Change only a setting or controller binding and quit. Run the same command with `settings` in place of `baseline`.
3. Reach a new checkpoint or earn a score and quit. Repeat with `progress`. The checker compares file hashes and tests candidate files through PlayBound’s filtered backup and restore in a temporary folder. Review each candidate. If progress shares a file with settings, review a field-specific selector first.
4. Create a second disposable profile outside the first one, on the same build with different controls and no store sync. Close the game. Run `node launcher/scripts/check-native-saves.js clean "<second profile>" "<evidence>"` with the original evidence folder. If any candidate file already matches the source, use a fresh profile. A partial store sync could hide an incomplete restore.
5. Restore only the reviewed candidates to that second profile. Before starting the game, repeat step 4 with `restored`. The checker compares the restored bytes to the first profile and checks the other observed files against the second profile’s own readings.
6. Relaunch the game. Confirm the checkpoint or score loads and the second profile retains its controls. Record the build and visible result for review.
7. Close the game. Repeat step 4 with `reopened` on the second profile. Investigate any missing or empty slots and any changed preferences. Review rewritten files against the progress you saw in the game. A changed play clock can be harmless, but a game can also replace a save with a new one. Keep every reading out of Git. Each contains relative filenames and hashes. Repeating a trial requires a fresh evidence folder.

For games with a score table or a reusable checkpoint slot, add two readings between `settings` and `progress`. Launch to the title screen, quit without playing and take `idle`. Earn a score or save a checkpoint and take `first`. Beat that score or update the **same slot** and take `progress`. These readings exclude files that changed during the idle launch or only changed on one of the two runs. Use the ordinary sequence for games that create a new file at every checkpoint.

| Native Windows release | Repeat trial |
|---|---|
| Samurai Shodown IV, GOG 1494927564 | Beat a local score twice in NeoGeo.exe. Exclude emulator memory and the arcade ROM. |
| The King of Fighters ’97 Global Match, GOG 1622647555 | Compare two offline runs. Check the second profile without signing into online rankings. |
| The Last Blade 2, GOG 1956006479 | Compare two local scores, keeping the second profile’s controls. Exclude the separate arcade set. |
| Shooting Game KARI, Steam 2088520 | Repeat the same mode and difficulty in ShootingGameKari.exe. Check a fresh offline launch for a durable score. |
| Smith and Winston, itch.io | Advance the same solo slot twice. Exclude data/settings.ini. Test Steam 942250 independently. |

The checker never uploads files or changes a player's saves. Passing its byte comparison alone cannot verify an in-game restore. Keep cloud sync disabled until the game itself has loaded the restored data. Follow the catalog workflow above for approved locations.

For versioned save directories, `path` may be a selector:
`{ "parents": "%DOCUMENTS%/My Games", "newestChildMatching": "^Wesnoth[\\d.]+$", "child": "saves" }`.
The case-insensitive expression matches immediate directory names only. The
most recently modified matching directory wins (name descending breaks ties),
matching the legacy resolver; no match returns no save directory. `child` is
a relative directory without traversal. With no `newestChildMatching`, the
selector uses the first existing parent, otherwise the first expanded parent.
`parents` accepts one path or an ordered array of paths.

For a game that chooses an existing user root before it creates any saves, use
`{ "preferExisting": ["%HOME%/Documents/triplea"], "defaultRoot": "%HOME%/triplea", "child": "savedGames" }`.
The first existing directory wins; otherwise `defaultRoot` supplies the destination.
Selection checks the parent, not whether its save subfolder exists. This preserves
the game's precedence on a new computer. The selector creates no directories,
rejects linked roots/save subfolders, and reports filesystem access failures.
It ignores `fallbackPath` and can be used as a filtered rule's `directory`.
Older launchers fail closed on this selector. Release the capability before
activating dependent recipes; custom locations configured inside a game still
require separate support.

For installer packages whose recorded directory may be `bin` or `bins`, use
`{ "ancestor": "{exeDir}", "marker": "assets/packed.pak", "child": "storage", "maxParents": 2 }`.
This starts at the selected edition's actual executable directory and checks
that directory plus at most four parents (default two) for an exact marker file.
It returns the child directory beneath the nearest match, including before the
first save exists. Missing markers, unavailable executables, invalid paths and
symlinked candidates fail closed; `fallbackPath` is intentionally ignored for
this selector. It may also be the `directory` in a filtered save rule. Older
launchers ignore this new selector, so release the capability before activating
recipes that need it. This does not parse custom paths inside the marker file;
such installations need a separately verified recipe.

Nested exact marker paths such as `assets/packed.pak` are supported by the
cloud-completion launcher. Each intermediate component must be a real directory
and the final component a real file. Linked components, empty segments, dot
segments, wildcard markers and Windows path aliases are rejected. Older clients
reject these nested markers and do not select a save directory.

New native-platform profiles can gate their directory with
`{ "requires": "native-runtime", "path": "%XDG_CONFIG_HOME%/Example/saves" }`.
This requires the actual selected executable in the save context and rejects
Windows `.exe`/`.com` executables on Unix. A native path is not a Wine prefix.
Do not add an ungated fallback that lets older clients bypass this check.

For progress stored alongside private settings, filtered directories support
`quakeCvars` (exact archived cvar names) and `jsonFields` (exact typed scalar
paths). These require their corresponding `quake-cvars` or `json-fields`
directory capability selector. Snapshot and cloud artifacts contain only the
selected progress. Restores merge it into the current file before committing
the transaction, preserving other settings and credentials. Missing incoming
fields preserve current values; explicit zero/false values restore resets.
Malformed or ambiguous inputs abort; they never fall back to copying the whole
file. New recipes must test projection, merge, rollback, safety snapshots and
old-client rejection. Describe partial coverage accurately in the restore notice.

Account-specific Steam saves use a `steamAccount` directory selector with an
exact decimal `appId` and relative `child`. They require a unique selected Steam
account, bound before launching the game and rechecked before file operations.
Do not select the newest userdata directory or scan every account. Local history,
cloud storage and sync timestamps are separated by account, app and edition;
snapshot metadata must agree before restore. Old unbound snapshots cannot be
silently adopted into this namespace. Account changes during staging abort before
live files move. This selector requires the cloud-completion launcher.

When a marker occurs in multiple directories, an ancestor search alone is not
enough. `verified-launch-root` binds the actual executable, working directory,
arguments and an exact reviewed configuration hash. The `xr-engine-default`
contract rejects custom filesystem configs and rechecks the launch context
before mutating saves. This prevents a nested `bins/fsgame.ltx` from redirecting
a Lost Alpha restore into the wrong `appdata` directory.

`effective-retroarch` resolves the actual managed runtime, core, ROM and config
stack. Its filter is derived at runtime: only that ROM's battery/NVRAM files and
eligible per-game memory card are selected. Shared cards, save states and other
ROMs are excluded. Missing or incomplete first-run configs remain unsupported;
the launcher does not invent paths or overwrite emulator preferences. Initial
catalog coverage is the reviewed managed Windows route only.

`%SAVEDGAMES%` resolves the Windows Saved Games known-folder registry value,
including redirection. An ambiguous or failed lookup never authorizes a guessed
home directory. Operations recheck the destination before writes. A recipe's
optional `notice` describes its restore limits in at most 300 characters; the
research record holds the detailed evidence and exclusions.

`fallbackPath` accepts the same forms as `path` and is used when none of the
primary save directories exists. `%USERDATA%` identifies the launcher's managed
data directory; an unavailable token resolves to no candidate. These operations
only choose a path: they never create folders or change player files.

Luanti, Battle for Wesnoth, Warzone 2100 and Baseball Stars 2 now use
the catalog recipes recorded in `launcher/services/saveLocations.migrated.json`.
Keep the portable world and managed RetroArch bindings, platform-specific
save directories and file filters when refreshing the bundled catalog.
Clearing a recipe must disable its old fallback too. The original dynamic
migration payload predates those bindings and must not be reapplied.

`include` optionally lists **top-level** file/folder names when saves live
beside game assets. Snapshot size checks, cloud uploads and restores all honor
that allowlist. Restore preserves unrelated assets and creates a safety snapshot
of the old saves. `*` and `?` filename patterns are supported without recursing
outside those selected entries. Do not use an empty allowlist or paths containing
separators. A game/edition needs a real play/save/restore test before setting
`verified`; tests of the transport alone do not establish game compatibility.

Game and promotional pages derive save, graphics, hardware-default and
compatibility-preset claims from catalog entries, with edition/platform scope.

## Account-owned and selected-folder saves

`steam-account-root` selects an exact SteamID64 child outside Steam's userdata
tree. Its descriptor is `{ appId, location: { root: "local-low", path } }`;
`path` contains exact relative segments under the Windows user's LocalLow
directory. Use it inside a filtered save path. The active Steam account is
captured before play and rechecked before backup, upload and restore. Snapshots
retain account/app ownership and separate cloud namespaces. Legacy unowned
folders, other account directories and Wine prefixes are not fallbacks.

`julius-root` binds the reviewed Julius 1.8.0 executable to its effective Caesar
III data folder. Its descriptor contains `version`, `platform` and
`executableSha256`. Darwin also requires `infoPlistSha256` and `sdlSha256`.
Only untransformed `*.sav` files are accepted.
The launcher supplies actual arguments/CWD and platform preference roots;
the adapter validates asset markers and bounded `data_dir.txt` contents using
upstream selection order. Ambiguous roots, changed inputs, unreviewed binaries
and running games fail closed. The prelaunch binding is retained after play,
so a changed preference cannot redirect the automatic backup. Separate settings
remain local. The macOS contract covers the reviewed bundle's inner executable
launched directly, with its Resources base and native Application Support path.
An `.app` handoff through LaunchServices has no verified game working directory
and remains unsupported; custom builds are also excluded.

`syndwars-root` pins the reviewed Windows SyndWarsFX build and its 32-bit
registry selection. Confirmed missing keys select the actual working-directory
save folder; a registered installation selects roaming saves. Denied, malformed
or uncertain registry reads cannot masquerade as missing keys. Only `*.sav`
progress is included, and the selection is rechecked during operations.

`bio-crisis-save-root` recognizes the reviewed BioCrisis 1.2 binary and reads
its bounded INI configuration without modifying it. It follows the effective
Assets/Save paths, copies only slots, battle scores and clears, and leaves
settings and separate Player counters local. Path changes invalidate a binding;
unrelated settings changes do not redirect it.

`solarus-root` pins the reviewed Windows engine and quest trees, including the
quest's write-directory declaration. It accepts only the supported native CLI
launch and copies three save slots. A located engine without that reviewed
quest package is not sufficient. Initial hashing is reused only while strong
file identities and directory membership remain unchanged.

Native bindings use the existing save-operation exclusion and recheck external
process activity at mutation boundaries. These checks are not an OS lock against
an unrelated process starting between checks. Prelaunch roots are retained after
play; an automatic backup cannot silently switch to another valid save folder.

These capabilities require a matching launcher release. Older launchers reject
the unfamiliar selector instead of guessing a directory. Source review and
synthetic transport tests must not be described as gameplay acceptance.

## Rollout of the first migration

The first 30 games moved out of launcher code are in
[`catalogFixes.migrated.json`](../launcher/services/launchFixes/catalogFixes.migrated.json),
which the tests use. The catalog wave that writes them applies when the pull
request merges. `npm run dist:*` refuses to build while the bundled catalog is
missing any of them, so a launcher without them cannot ship.

The guard runs for Windows as well as Mac and Linux. Clearing the Launch fixes
field saves `{}` as an explicit rollback. Null or an absent field on a migrated
game blocks packaging until the migration is applied. The catalog API always
returns the fixes field so a removed fix cannot survive in an older cache.

Play refreshes the game and edition recipe. Successful edition updates are
saved with the install for offline use, including removal of an override.
Removing a recipe stops future application; it does not undo files already
changed by that recipe. Use a corrective recipe when a file change must be
reversed. JSON merges refuse malformed existing settings instead of replacing
the player's settings with defaults.

## Native macOS Unreal Engine 1 assets

`macUnrealAssets` installs a checksum-pinned native application bundle plus a
checksum-pinned original data image. It requires explicit publisher-terms
acceptance. The operation copies only Maps, Sounds, Music and Textures, uses
the bundle's UCC to decompress maps, and rejects missing output even if UCC
returns success. It never copies the obsolete CD System binaries.

The app and data are staged together. Existing managed GameData is preserved
before promotion, including settings and user content. The original user-level
Application Support directory is not modified. A managed play.command starts
the native binary with its private GameData/System preferences directory.

Recipe fields: appName, binaryName, appSha256, dataUrl, dataSha256 and termsUrl.
All downloads remain upstream; no game files are uploaded to PlayBound Blob.
The recipe requires installCapabilities=platform-routes-v2. Earlier launchers
must not receive the app-only Mac download as a complete game installation.

Native acceptance is in launcher/scripts/check-mac-unreal-install.js and the
Check native Mac game installation workflow. Local mocked tests do not prove
native engine compatibility. Do not activate a catalog recipe before native
acceptance succeeds.

## Prepared Java editions

Use `installConfig.playbound_installer.fixes.javaClasspath` only on an
`external_installer` edition that imports original media itself. Keep the
ownership dependency. Leave the installer kind unset. The player installs
the publisher's package, starts it once to import the data and prepare the
runtime, then selects that folder in PlayBound. It remains a player-owned
installation. Older launchers can use the publisher's launch file manually.

Review each publisher archive independently. Record the exact root JAR,
Java major version and one target per platform and CPU. Each target has a
main class and a digest from `javaClasspath.distribution`. The digest covers
the relative names, order and SHA-256 hashes of the game and every library.
The only input read from launch.bat or launch is the ordered list after
`-cp`. There is no shell evaluation. Check the actual Java options against
the preset before using it. Always rerun the checks after an upstream update.
The publisher's local runtime must already exist under jdk<major>. Removing
the fix revokes the prepared launch on refresh and leaves the folder alone.

For [Severed Chains 3.0.0](https://github.com/Legend-of-Dragoon-Modding/Severed-Chains/releases/tag/release-3.0.0)
the Windows x64 classpath and both Linux and macOS architectures were checked
against release archives. Windows passed Corretto 25's dry run. These checks
do not verify a playable title screen with original media.

## Paired editions

Set `installConfig.playbound_installer.fixes.editionChoice` on the alternate edition through the reviewed catalog wave. Use a same-game edition slug or `official` for `base`, an explicit list of supported `platforms`, a short `label` and a player-facing `detail`. Verify both builds can coexist. Describe save or multiplayer requirements. This metadata only offers a choice. It never installs files or changes the default automatically. Removing the field removes the offer on refresh and leaves the player's installed builds and preference intact. See [the catalog review](edition-enhancements.md).
