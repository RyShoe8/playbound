# Local Castlevania / Deadeus follow-up

Static local inspection completed. This records the initial inspection; the RetroArch gap is superseded by the integrated F4 capability below. Castlevania remains device-bound. No game was executed, no personal save contents were read, and no H/J integration files were edited. File hashes, symbol offsets, precise inspection scope and the non-secret RetroArch key observations are in `cloud-completion-F3-local.research.json`.

## Castlevania ReVamped

The launcher installation record identified the licensed standalone installation under `C:/Users/rysho/PlayBound/Games/castlevania-revamped`. Its readme documents controls, not a portable export/import facility. The installed native YYC executable contains `ds_map_secure_save`, `ds_map_secure_load`, campaign slots `Simon0.sav`, `Simon1.sav`, `Simon2.sav`, `SimonRush.sav`, and `Castlevania_Endings.sav`. `Castlevania_Options.sav` is separate settings data.

The `data.win` string table's export/import symbols belong to input profiles and bindings; they are not evidence of campaign portability. No campaign portable format was identified in these installed artifacts. The binary literals corroborate the pinned official source already recorded in F, whose save-point writer and loader use GameMaker secure maps. They do not independently prove every native call site.

**Actual remaining boundary:** device-bound encoding, not save-root selection. A supported game-author export/import on the creating device or an upstream format change is needed for cross-device restore. Do not add a directory-only recipe or mistake controller profile export for save export. Existing window fixes remain untouched.

## Deadeus / managed RetroArch

No Deadeus installation record or matching local ROM/archive was found in the explicitly scoped locations listed in the JSON evidence. This does not claim the ROM is absent from every disk. Its catalog archive filename alone cannot establish the ROM basename.

The managed RetroArch installation exists. Its selected path settings establish the following **local baseline**, not a universal recipe:

- Battery saves use `:\saves`, states use `:\states` (portable runtime-relative path syntax).
- Both are sorted by core; content-directory sorting and save-in-content-directory are off.
- Automatic core/content overrides are enabled. The Gambatte override directory exists.
- Shipped Gambatte core info identifies `Gambatte` and `gb|gbc|dmg` support.

Current launcher code chooses Gambatte for `.gb`/`.gbc`, retains the selected `romFile`, then changes `launchPath` to the emulator executable. Its appendconfig pins system/config paths but does **not** pin save/state paths. Therefore `exeDir` alone loses the game identity, and the baseline config cannot settle an enabled per-ROM override.

**Exact parent handoff:** preserve actual ROM path + core identity in save context; resolve portable/default paths and base/append/core/content-directory/content overrides with the actual runtime precedence; apply battery/state sorting and content-directory flags separately; select only the actual ROM's battery save and compatible core/version state files. Never snapshot the whole shared Gambatte directory. An alternative is explicit per-game roots with matching-file migration, rollback and a defined conflict policy for overrides. Detailed requirements are enumerated in the JSON evidence.

Follow-up: [F4](cloud-completion-F4-retroarch.research.md) implements and tests effective RetroArch config/ROM resolution using synthetic launch fixtures and actual SaveData round trips. This closes the missing reusable resolver for the supported Deadeus route, integrated through `managedRetroArchSaveLaunch.js` and awaiting client release. A real ROM is not required to validate that contract. Castlevania remains device-bound; synthetic file copying cannot prove decryption portability. Existing F/F2 recipes remain unchanged.
