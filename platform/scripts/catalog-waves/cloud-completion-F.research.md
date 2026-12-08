# Cloud-save completion F

Prepared guarded catalog operations only. Source review and synthetic file backup/restore; **not gameplay tested**. No DB/pending writes or game execution. Public current install and edition observations are in the companion JSON.

Active file recipes are Windows-only. Native-platform labels do not establish the runtime used by an install route. Full containing fields are guarded because they are Mixed schema fields, but only saves changes semantically.

## Outcomes

### 2045-drone-aces — recipe-partial

Windows campaign and Sector 00 save slots; explicit slot-family allowlist excludes Flight Lab account, user-level library, replays and settings. Static shipping executable contains progression fields, save-slot literals, project name and Unreal SaveGames writer format. Known default campaign path existence was checked without opening any personal save.

**Platform/edition limits:** Catalog demo Windows only; no Linux/macOS/Wine path inference. Public catalog .548 and current itch .559 differ; compatibility was not gameplay tested. Custom userdir, legacy Unity saves, editor levels and replay export are outside this recipe.

Evidence: [1](https://caveia.itch.io/2045-drone-aces); [2](https://dev.epicgames.com/documentation/en-us/unreal-engine/saving-and-loading-your-game-in-unreal-engine); [3](https://forums.unrealengine.com/t/save-and-loading-doesnt-work-in-packaged-build/614014); `installed: DroneAces2045/Binaries/Win64/DroneAces2045Demo-Win64-Shipping.exe`.

### 8bit-killer — no-durable-progression

No run-save feature; explicit saves:false. PCGamingWiki documents no save feature; current official archive contains executable, music and control readme, no documented persistence interface. The shipped readme alone does not prove absence, so provenance explicitly includes the community finding.

**Platform/edition limits:** Official Windows game only; not similarly named sequels or ports.

Evidence: [1](https://www.pcgamingwiki.com/wiki/8Bit_Killer); [2](https://locomalito.com/games/8bit-killer); [3](https://locomalito.com/files/8bit-killer.zip).

### aneurism-iv � server-managed-client-progression

Client progression belongs to the connected server. No client campaign recipe or hosting change is required. Local dedicated/listen-server world snapshots are a separate hosting feature, not a client catalog blocker. Official Windows/macOS Steam routes; no native path guesses.

Evidence: [server configuration](https://developer.vellocetsoftware.com/wiki/ANEURISM_IV/Server_configuration), [backups and updates](https://developer.vellocetsoftware.com/wiki/ANEURISM_IV/Backups_and_updates).

### alien-swarm — recipes-with-edition-overrides

Windows original: swarm/save/*.campaignsave. Reactive Drop: reactivedrop/save/*.campaignsave. Lambda Wars: lambdawars/save/**. Each requires its own actual executable marker; no cfg copying. Source campaign writer stores mission completion, marine progression and player roster. Medals/XP are Steam RemoteStorage PersistentMarines.dat and are deliberately left to Steam.

**Platform/edition limits:** Windows only; custom -game roots and dedicated-server installs excluded. Reactive Drop recipe recognizes reactivedrop.exe only, not alternate x64/executable aliases. Original, Reactive Drop and Lambda Wars use separate game roots and cloud edition namespaces. Real editions receive full saves overrides; virtual official receives no row write.

Evidence: [1](https://github.com/ReactiveDrop/reactivedrop_public_src/blob/af3be02c1d7db2cd07c41105e7519cf8edd66ce3/src/game/server/swarm/asw_campaign_save.cpp); [2](https://github.com/ReactiveDrop/reactivedrop_public_src/blob/af3be02c1d7db2cd07c41105e7519cf8edd66ce3/src/game/client/swarm/asw_medal_store.cpp); [3](https://github.com/ReactiveDrop/reactivedrop_public_src/blob/af3be02c1d7db2cd07c41105e7519cf8edd66ce3/README.md); [4](https://github.com/ReactiveDrop/reactivedrop_public_src/blob/master/src/game/server/swarm/asw_campaign_save.cpp); [5](https://github.com/Sandern/lambdawars-game/blob/master/lambdawars/GameInfo.txt); [6](https://github.com/mtkennerly/ludusavi-manifest/blob/master/data/manifest.yaml).

### among-us — recipe-partial-with-edition-block

Official Windows desktop: only playerStats3 local statistics. Cosmetics/currencies/XP use Innersloth linked accounts. Town of Us Mira explicitly disables inherited base stats recipe because its player/settings names and persistent achievement integration differ.

**Platform/edition limits:** Official Windows desktop Steam route only; no Microsoft Store WGS or Mac inference. Town of Us Mira Windows mod is not incorrectly labeled provider-managed/no progression.

**Remaining technical boundary:** Town of Us: released AchievementsAPI dependency owns persistent achievement serialization; TOU source delegates to it and appends _TOUMira to PlayerData/SettingsData filenames. Need exact installed dependency save-root and credential-free payload contract before selecting files. A dependency-aware file recipe may suffice; no new resolver is yet proven necessary.

Evidence: [1](https://www.innersloth.com/account-linking-on-among-us/); [2](https://github.com/mtkennerly/ludusavi-manifest/blob/master/data/manifest.yaml); [3](https://github.com/AU-Avengers/TOU-Mira/blob/main/TownOfUs/Patches/Misc/SaveFilePatches.cs); [4](https://github.com/AU-Avengers/TOU-Mira/blob/main/TownOfUs/Achievements/SharedAchievements.cs); [5](https://github.com/AU-Avengers/TOU-Mira/releases).

### battlefield-1942-anthology — recipe-partial

Windows Mods/bf1942/save subtree, preserving local profile names. Ludusavi separates campaign saves from Mods/bf1942/Settings; EA manual confirms profile-based saved campaigns. Installed package confirms BF1942.exe and Mods/bf1942 plus XPack1/XPack2 roots.

**Platform/edition limits:** Original campaign only; expansion roots are present but their init.con mounts are not proof of expansion save destinations. No Settings directory, key material or multiplayer config copied. Recipe requires the actual BF1942.exe directory; nested setup payload alone cannot resolve.

**Remaining technical boundary:** Expansion campaign coverage requires the engine save writer/archive menu scripts to establish whether saves use bf1942/save or per-mod roots. Do not infer payload paths merely from addModPath mounts. Existing filtered selector can express the resulting paths; no generic capability gap.

Evidence: [1](https://github.com/mtkennerly/ludusavi-manifest/blob/master/data/manifest.yaml); [2](https://eaassets-a.akamaihd.net/eahelp/manuals/battlefield-1942-manual_PC.pdf); `installed: Mods/XPack1/init.con`; `installed: Mods/XPack2/init.con`.

### boll-deluxe — recipe

Windows Old Engine SBDX_save/*.cfg contains time records and the serialized options/statistics map with unlock progress. Settings inseparable from unlocks are knowingly restored too, as authorized. Cache and custom assets are excluded.

**Platform/edition limits:** Official 2.1.5 family, catalog 2.1.5.2 Windows only. Source system_start derives modded filenames from a user-folder checksum; filenames are preserved but not remapped across users. No claims for New Engine.

Evidence: [1](https://github.com/nekonesse/Sonic-Boll-Deluxe-OE/blob/c760c60cb308702a09be2e56859db173d7788b1b/scripts/system_start.gml); [2](https://github.com/nekonesse/Sonic-Boll-Deluxe-OE/blob/c760c60cb308702a09be2e56859db173d7788b1b/scripts/saveopt.gml); [3](https://github.com/nekonesse/Sonic-Boll-Deluxe-OE/blob/c760c60cb308702a09be2e56859db173d7788b1b/scripts/ta_save.gml); [4](https://github.com/nekonesse/Sonic-Boll-Deluxe-OE/blob/c760c60cb308702a09be2e56859db173d7788b1b/scripts/ta_load.gml); [5](https://github.com/nekonesse/Sonic-Boll-Deluxe-OE/blob/c760c60cb308702a09be2e56859db173d7788b1b/_README%20AND%20DOCUMENTATION.txt).

### bombsquad � gated recipe prepared in F2

Exact shipped Windows 1.8.11 source now supports 74 scalar selectors for built-in campaign completion and ratings. The new helper exports these fields and preserves destination settings/credentials during merge. No high-score tables, accounts or mod-level exports.

See [F2 evidence and integration contract](cloud-completion-F2.research.md). Parent/Hagent integration and launcher release are required before activating the deferred F2 recipe. F itself still makes no BombSquad change.

### castlevania-revamped — blocked-device-bound-save

Official source saves campaign data with ds_map_secure_save and loads it with ds_map_secure_load; GameMaker documentation binds these saves to the creating device. Copying encrypted files would advertise cross-device recovery that does not work. Existing window resize fix remains unchanged and this game has no wave operation.

**Platform/edition limits:** Windows and native Ubuntu catalog archives. Not the separate Performance Edition or another Castlevania engine.

**Remaining technical boundary:** Requires in-game export/import on the original device into a portable format or an upstream save-format change. A generic path resolver or synthetic file-copy test cannot fix device-bound encryption.

Evidence: [1](https://github.com/LSDonkeyKong/Castlevania-ReVamped-Open-Source-Edition/blob/b6097c4ffe1e356224bd1239df67515839b89db6/objects/objSavePoint/Alarm_0.gml); [2](https://github.com/LSDonkeyKong/Castlevania-ReVamped-Open-Source-Edition/blob/b6097c4ffe1e356224bd1239df67515839b89db6/scripts/save_functions/save_functions.gml); [3](https://manual.gamemaker.io/monthly/en/GameMaker_Language/GML_Reference/Data_Structures/DS_Maps/ds_map_secure_save.htm).

### citadel-remonstered — recipe

Installed PC 1.0.8 package resolves NW.js dataPath/Citadel and explicitly documents the Windows default %LOCALAPPDATA%/Citadel/User Data/Default/Citadel. Allowlist contains citadelGameState, S0-S4 and QS. Main state holds slot labels and settings, so both restore together. Browser database, cookies, logs and credentials are excluded.

**Platform/edition limits:** Catalog GOG Windows route only. Official PC wrapper uses the WebGL JS engine, not old Amiga assembly or Cytadela. Browser/localStorage fallback, custom NW user-data paths and upstream Linux builds are excluded. No personal save contents inspected.

Evidence: [1](https://www.citadel-universe.com/versions.html); `installed: package.json`; `installed: run.html`; `installed: game/citadel.bundle.min.js`.

### core-keeper — recipe-partial

Windows GOG offline profile GoG/0: allowlisted character JSON, world gzip, worldinfo and map files. Exact offline root is corroborated by independent community reports; schema from Core Keeper wiki. Does not copy prefs, accounts, backups or infer an online account ID.

**Platform/edition limits:** Public route is GOG, not Steam. Galaxy cloud ownership is provider-managed; linked/other-account local roots are not remapped. Linux marketing support does not establish native installation through this Windows-targeting external route, so Linux and macOS explicitly disabled.

**Remaining technical boundary:** Full offline/online equivalence would need effective store/account identity and an explicit supported migration contract. Current recipe intentionally covers only stable offline profile 0. Ludusavi Steam paths are not blindly applied to the catalog GOG route.

Evidence: [1](https://corekeeper.atma.gg/en/Save_data); [2](https://www.reddit.com/r/CoreKeeperGame/comments/1f7zi0k/); [3](https://www.reddit.com/r/CoreKeeperGame/comments/1f7omil/); [4](https://www.gog.com/forum/core_keeper/problem_with_savegame_and_galaxy); [5](https://github.com/mtkennerly/ludusavi-manifest/blob/master/data/manifest.yaml).

### counter-strike-source — provider-managed-no-campaign

Explicit saves:false. Standard game is match-based; durable lifetime stats/achievements are Steam-owned. Community manifest categorizes cstrike/cfg and Steam userdata as configuration rather than campaign saves.

**Platform/edition limits:** Catalog Windows/Linux Steam route. No custom server-plugin databases, demos or user configuration copied. No installed Mac route inferred from historical marketing.

Evidence: [1](https://store.steampowered.com/oldnews/3976?l=english); [2](https://github.com/mtkennerly/ludusavi-manifest/blob/master/data/manifest.yaml).

### deadeus — blocked-emulator-effective-path

Game Boy ROM is launched using shared managed RetroArch. Local launcher launch configuration sets system/config roots but does not pin savefile_directory or savestate_directory. Content/core overrides can redirect both. Copying the shared runtime would capture other games and account settings.

**Platform/edition limits:** Catalog Windows wrapper only; no native paths guessed for other hosts. Archive public download returned 403, but the concrete blocker is shared emulator save ownership, not missing web documentation.

**Remaining technical boundary:** Feasible parent capability: resolve effective RetroArch save/state root after base/core/content overrides, sort-by-core/content settings and actual ROM basename; or pin per-game directories with migration. Then select only that ROM battery save and compatible core states; never copy the entire emulator profile.

Evidence: [1](https://docs.libretro.com/guides/overrides/); [2](https://docs.libretro.com/guides/directory-config/); `launcher/services/retroArchLaunchConfig.js`.

## Validation

`node --test launcher/services/cloudCompletionF.test.js` covers every active recipe: actual resolver, exact selection, excluded sibling/config/account fixtures, snapshot/restore, reversible safety snapshot, inactive platforms, recipe removal and edition override boundaries. Fixtures are synthetic; their bytes and illustrative filenames do not claim to be playable saves.

Offline catalog validation uses only exported `parseWave` and `validateWaveValues`, never the apply/check command. No commits.

Final validation: **11 tests passed, 0 failed; 12 operations passed offline parse/schema validation.** Nine active file recipes. No native Mac/Linux additions in this wave, so the new native-runtime wrapper is not applicable. Unix file profiles are explicitly disabled.
