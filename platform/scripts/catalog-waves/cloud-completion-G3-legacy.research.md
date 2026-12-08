# Legacy catalog saves — G3

Prepared **two guarded game operations / six native platform recipes**. No apply, release, gameplay test, inventory/pending edit or commit. Existing `modsDir` and other settings are preserved; no edition or installer fields changed. G2 remains separate and unchanged.

## Battle for Wesnoth 1.18.7

Pinned source: [`200d1e277f2d3bd8678e98b0d0e49a2fd2c07068`](https://github.com/wesnoth/wesnoth/blob/200d1e277f2d3bd8678e98b0d0e49a2fd2c07068/src/filesystem.cpp). Version suffix is **1.18**, not newest directory or 1.18.7.

- Windows: `%DOCUMENTS%/My Games/Wesnoth1.18/saves`.
- Official sandboxed macOS: `%HOME%/Library/Containers/org.wesnoth.Wesnoth/Data/Library/Application Support/Wesnoth_1.18/saves`. The release Xcode project enables the [sandbox entitlement](https://github.com/wesnoth/wesnoth/blob/200d1e277f2d3bd8678e98b0d0e49a2fd2c07068/projectfiles/Xcode/Resources/Wesnoth.entitlements); filesystem.cpp documents this exact container and unsigned-build migration. Unsigned custom Mac builds are excluded; do not choose between two existing roots by modification time.
- Linux: `%XDG_DATA_HOME%/wesnoth/1.18/saves`, default `~/.local/share`. Catalog Linux URL is **source tarball**, not a working one-click binary installer; recipe supports a located native 1.18 executable.

Only direct save files (`*`), including compressed/uncompressed games and replays. Savegame.cpp writes these files directly under saves. Preferences, credentials, campaign completion badges in preferences, add-ons and add-on persistent variables are not included. Restore needs matching game/add-on versions. `--userdata-dir`, relative portable paths and compile-time PREFERENCES_DIR overrides are outside these standard profiles. Official edition has no save override. Existing modsDir is untouched.

## Warzone 2100 4.7.0

Pinned source: [`7d3d8e51a61ceee89e6bf672a41337e1a9cd7392`](https://github.com/Warzone2100/warzone2100/blob/7d3d8e51a61ceee89e6bf672a41337e1a9cd7392/src/version.cpp). Tagged releases use **unversioned** app-directory names. The catalog win_x64_archive ZIP is explicitly the regular build in release CI, not the separate portable installer.

- Windows: `%APPDATA%/Warzone 2100 Project/Warzone 2100/savegames`.
- Native macOS: `%HOME%/Library/Application Support/Warzone 2100/savegames`.
- Native Linux: `%XDG_DATA_HOME%/warzone2100/savegames`, default `~/.local/share` when XDG is unset; an explicitly empty XDG environment value is outside the verified PhysFS behavior.

Only `campaign/**/*` and `skirmish/**/*`: companion directories are required alongside the top-level save metadata, including autosaves. Main.cpp and game.cpp establish the payload; PhysFS establishes platform roots. No global config, identity, replay directory or mods. Existing official edition has no save override. Catalog currently selects Windows assets; native Mac/non-sandbox Linux recipes cover located native installations, without changing installers. Flatpak/Snap, Windows Store redirection, `.portable` and `--configdir` are excluded. Portable mode uses an executable-prefix root; it must not be treated as the regular ZIP.

## Luanti 5.18.1 — concrete blocker, no operation

Pinned source: [`d4692a50d06084b2ad422a8c6b050693563225af`](https://github.com/luanti-org/luanti/blob/d4692a50d06084b2ad422a8c6b050693563225af/doc/world_format.md). Current Windows ZIP defaults RUN_IN_PLACE=1 and uses the **parent of bin/worlds**. Nonportable defaults still spell **Minetest**: Windows AppData/Minetest, Linux `~/.minetest`, macOS `~/Library/Application Support/minetest`. LUANTI_USER_PATH/MINETEST_USER_PATH, explicit worlds and custom builds alter ownership/root. The legacy Luanti-first AppData lookup does not describe the current portable ZIP.

The whole-world tree includes `auth.txt`/`auth.sqlite` password verifiers. `world.mt` is required world metadata but may contain PostgreSQL connection passwords and arbitrary mod settings. Copying it wholesale violates token-free scope; omitting it makes clean-machine restoration incomplete. All six editions (official, VoxeLibre, Mineclonia, NodeCore, Exile, Asuna) share this boundary and currently have no fixes override.

**Feasible reusable capability needed:** effective runtime-root binding plus a fail-closed key/value metadata sanitizer and backend validator. Verify local SQLite/files backends; allowlist required world identity/backend/mod-selection keys on snapshot copies; exclude auth/ban databases and external DB connection secrets; merge only permitted metadata on restore. Require matching games/mods and known world ownership. Do not promise all arbitrary mod-written files are credential-free. The research JSON specifies this contract. Existing legacy behavior was not silently disabled or rewritten; its credential/root risk remains an integration issue until resolved.

## Baseball Stars 2 — F / RetroArch boundary

Public official GOG route can select `bstars2.zip` or the native wrapper. Managed RetroArch needs trusted ROM/core binding and effective savefile/savestate roots after base/core/content overrides and sort settings, or per-game pinned directories with migration. The F research already identifies this reusable requirement for Deadeus; apply it to bstars2 rather than copying the shared emulator profile. No duplicate F operation or assumed native-wrapper save path added.

## Validation and release gates

Ten tests pass: **8 actual SaveData snapshots / 16 restores** across Windows, macOS, default/custom Linux XDG. Tests cover payload filtering, preserving settings, clean destination restore, native-runtime exclusion of missing/.exe contexts, relative-XDG rejection, old-field preservation and avoiding unrelated newer-version directories. Both public guards freshly match. Offline wave/model/launchFixes validation covers two records and six profiles; result recorded in JSON.

All new Unix profiles use the required native-runtime wrapper and need the next compatible launcher. Scope is standard roots under the stated modes, not automatic discovery of arbitrary user arguments or sandbox variants. Integration must refresh guards, preserve those limits, and finish physical native launch/save/restore acceptance. Source plus synthetic community rollout is supported; gameplay acceptance and complete catalog cloud coverage are not claimed.
