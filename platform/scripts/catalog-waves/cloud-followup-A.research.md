# Follow-up A: remaining TR-A save routes

One actionable operation: RTX SAVEGAME.WLD under the official imported data/WC1/GAMEDAT directory. Expected fixes are exactly the live TR-A saves:false policy; only the dotted edition fixes field changes. Other five live opt-outs are untouched. Windows-only, source/static and synthetic verification; not gameplay tested.

## wing-commander-35th-anniversary-edition/wing-commander-rtx

prepared-recipe: Exact imported campaign SAVEGAME.WLD only; guarded against current TR-A saves:false. Windows official package route only. Native Unix/Wine false.

[rtx-package](https://wingcommanderrtx.com/download/Wing-Commander-RTX.zip) [rtx-calls](https://www.wingcommanderrtx.com/manual/)

## resident-evil-containment

blocked-container-decoder: Actual five episode members now downloaded, CRC checked and hashed. Need a documented/static decoder for this nonstandard shipped container or author-decoded manifests; then prove each SavePath. No new launcher selector required if paths confirm Data/savedata/episode0..4. Live false remains unchanged.

[containment](https://www.moddb.com/mods/resident-evil-containment/downloads/resident-evil-containment) [containment-sdk](https://github.com/Gemini-REbirth/RE1-Mod-SDK/wiki/Manifest-file)

## resident-evil/bio-crisis

blocked-effective-ini-selector: Actual1.2 layout established; online1.26 is not substituted. Missing bounded effective INI selector, detailed below. Keep existing false until integrated/released; no default-path-only recipe.

[bio-source](https://github.com/ecruells/resident-evil-pc-decomp/blob/01730553e0a6430048f9043a5fe3a3de28654208/src/system/ConfigFile.cpp) [bio-root](https://github.com/ecruells/resident-evil-pc-decomp/blob/01730553e0a6430048f9043a5fe3a3de28654208/src/system/AssetPath.cpp)

## wing-commander-35th-anniversary-edition/wing-commander-reloaded

blocked-serializer-root-binding: Local compiled metadata proves separate campaign serializers, but no authoritative mapping of each serializer to effective root. Need IL2CPP method/native call mapping for campaign store construction and root selection, or developer source. A generic Unity full-directory profile would include unrelated settings/auth state.

[reloaded-package](https://wingcomreloaded.itch.io/wingcommander1reloaded)

## shock-troopers

blocked-payload-ownership: Steam mirror supplies quota/count only, not a publisher allowlist. Need the DotEmu binary remote-storage calls/file serializer or exact official payload manifest. Do not infer filenames from Metal Slug or use root wildcard based only on matching directories.

[shock-gog](https://remote-config.gog.com/components/galaxy_client/clients/49845890570543093?component_version=2.0.0) [shock-steam](https://api.steamcmd.net/v1/info/366270) [shock-pcgw](https://www.pcgamingwiki.com/wiki/Shock_Troopers)

## last-resort

blocked-title-specific-artifact: Need owned Code Mystics Last Resort static package (NeoGeo.exe and relevant shipped config/source), then inspect save writers. Same-engine Super Sidekicks proof does not identify this title's write path. No generic capability can establish unknown filename ownership by itself.

[last-store](https://www.gog.com/en/game/last_resort)

## New evidence

- [rtx-package](https://wingcommanderrtx.com/download/Wing-Commander-RTX.zip): Static licensed local installation under D:/Games/wing-commander-35th-anniversary-edition/wing-commander-rtx; HOW TO PLAY identifies 2026-12-04 cockpit-3d 16595a2; imports owned assets to data/WC1 and preserves saves on setup. No binaries executed.
- [rtx-calls](https://www.wingcommanderrtx.com/manual/): Additional proof comes from the matching shipped PE/PDB, not the manual alone. ImageBase 0x140000000. At VA 0x140001aa0 runtime checks SDL_GetBasePath()+../data/WC1/GAMEDAT/MODULE.000; 0x140001ac8 formats ../data/WC1; 0x140001ae7 calls SdlChangeDirectory. GameMain 0x14007d59f selects gamedat and loads _chdir. SaveGame 0x140056749 selects SAVEGAME.WLD; 0x140056750 calls OpenDataFileOrDie; 0x14005676d WriteDataFileAtOffset. OpenDataFileOrDie 0x14005b11a invokes _open on that relative filename. CreateEmptySaveGameFile 0x140055ed3 uses the same name and CreateDataFile/_open. No assumptions about modern upstream SDL ports or other WLD assets.
- [containment](https://www.moddb.com/mods/resident-evil-containment/downloads/resident-evil-containment): Fresh official CDN URL obtained through existing launcher public ModDB resolver. All five ZIP members extracted with zipfile CRC verification into TEMP. Every member fails 7za listing: Cannot open the file as [7z] archive / Is not archive. They do not start with 7z signature 377abcaf271c. No decoded SavePath claimed.
- [containment-sdk](https://github.com/Gemini-REbirth/RE1-Mod-SDK/wiki/Manifest-file): SavePath is mod manifest controlled. Official SDK tree 875af9b198308ffb7d3a74d4fe34bbbd91778b48 has mod templates/tools but does not expose the shipped custom episode decoder. Empty outer episode directories cannot substitute for manifest proof.
- [bio-source](https://github.com/ecruells/resident-evil-pc-decomp/blob/01730553e0a6430048f9043a5fe3a3de28654208/src/system/ConfigFile.cpp): ResolveConfiguredPath lines173-182: relative values anchored to actual binary directory. ConfigFile_Find lines260-282: beside-executable config wins, with cwd development fallbacks if missing. ReadConfig lines491-536: default Assets=exeDir, Save unset; nonempty Assets.Path and Save.Path override independently. Reference engine source is corroborative; not claimed identical to custom BioCrisis binary.
- [bio-root](https://github.com/ecruells/resident-evil-pc-decomp/blob/01730553e0a6430048f9043a5fe3a3de28654208/src/system/AssetPath.cpp): SetSaveRoot lines316-331 and GetSaveRoot lines333-355 choose explicit Save root, else base/SAVE, through platform case resolution. Local smoke installation has the BioCrisis1.2 executable/package instructions and config template. Package instruction: independent folder, owned USA data copied, run residentevil.exe. Only path configuration semantics retained; no player values retained.
- [shock-gog](https://remote-config.gog.com/components/galaxy_client/clients/49845890570543093?component_version=2.0.0): Prior inspected publisher enabled location LOCALAPPDATA/shocktro. Root evidence does not identify exact filename payload.
- [shock-steam](https://api.steamcmd.net/v1/info/366270): Public application-info mirror fetched in this followup: ufs={maxnumfiles:"4",quota:"4000000"}; NO savefiles/pattern fields. This is not Metal Slug-style publisher AutoCloud flat-* evidence.
- [shock-pcgw](https://www.pcgamingwiki.com/wiki/Shock_Troopers): Same Windows directory listed for saves and configuration. No filename-level distinction.
- [reloaded-package](https://wingcomreloaded.itch.io/wingcommander1reloaded): Static actual Unity IL2CPP metadata v31 inspected. Campaign save JSON and save-slot-ID validation strings; player-career-/campaign-flight- prefixes; Wc2RemakePilotSaveFolder and savegame.wc2/so1/so2. WCUnity.WC1.GameFolder selects external assets, not proof of progression root. Metadata also includes credential/leaderboard-secret-related fields: broad persistentDataPath or registry export is not safe. Do not mistake neuromancer SDL port documentation for this Unity edition.
- [last-store](https://www.gog.com/en/game/last_resort): Official Windows Code Mystics port. Targeted installed-directory and downloaded-package checks found no title-specific artifact in D:/GOG, D:/Games, D:/SteamLibrary/steamapps/common, D:/Download or user Downloads. No third-party commercial download used.

## BioCrisis capability handoff

Start with actual launched Windows executable plus adjacent existing config.ini; fail closed when absent rather than guessing cwd development fallback. No game-slug conditional.

- Bound config bytes and line length; require regular unlinked file, no NUL, duplicate/ambiguous relevant sections or keys; stable open identity, post-read fstat size/mtime and path identity.
- Read only [Assets] Path and [Save] Path. Empty Assets => executable directory; nonempty relative paths => executable directory; valid absolute paths remain absolute. Empty Save => effective Assets/SAVE; nonempty relative Save => executable directory, NOT Assets directory.
- Mirror game path parsing and case resolution; reject ambiguous/case-colliding roots and symlink/reparse traversal. Reject drive-relative/UNC/device aliases unless explicitly supported with ownership validation.
- Attach synchronous assertCurrent ownership/fingerprint callback and run it at backup/restore mutation boundaries; detect config or executable replacement. Do not create config, migrate saves, change paths or fall back to an old default.
- Allow only savedat*.dat, sbattle.dat, clears.dat after custom1.2 writer verification. Exclude config.ini (contains separate display/input and player counters); no whole-file preferences sync.
- Integrate with launch/saveOperations and schema, release client before catalog activation. Synthetic fixtures: empty overrides; relative/absolute Assets; independent relative/absolute Save; missing/malformed/duplicate keys; links; config rewrite/replacement; changed path at restore; default/case precedence.

## Validation

See companion test and validation-result files. Synthetic fixture bytes are invented. No game executable, installer or personal save was executed/read for validation. Paths are injected for portability. Detailed binary/member SHA256 receipts are in research.json; bulky artifacts stay in TEMP.

Final validation: **4/4 tests passed; 1/1 operation passed strict schema/catalog validation.** Both wrapper/bin synthetic roundtrips preserve owned-base saves and excluded settings, and safety undo restores the replaced campaign bytes. No physical gameplay claim.
