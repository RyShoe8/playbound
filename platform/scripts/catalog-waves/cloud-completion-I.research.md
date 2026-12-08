# Cloud completion I and I2: reviewed final proposals

I contains 10 guarded operations. I2 adds two follow-up operations: full Shadow Warrior slots (expected exactly I.set) and owner-bound Risk of Rain 2. Only saves change; existing unrelated fields are retained. No catalog apply or launcher release performed.

**Source review and synthetic verification only; not gameplay tested.** Inseparable progress/preferences return only on explicit restore. Credentials are excluded. All new file recipes are Windows-only; no native/Wine root is inferred from marketing platforms.

Evidence: [public snapshots and source findings](cloud-completion-I.research.json), [static installed-package hashes](cloud-completion-I.local-evidence.json), [community manifests](cloud-completion-I.community.json), [Steam XML review](cloud-completion-I.steam-profile-evidence.json). Ludusavi/PCGamingWiki lineage is disclosed rather than counted twice. No user save contents or real Steam identities were read.

## project-celeste — provider-managed

Windows Celeste launcher route, virtual official edition; server progression managed by Celeste. Offline scenarios/custom characters excluded as content.

Celeste online civilization progression remains on the service. The community manifest identifies only a configuration XML; offline-mode community documentation describes scenarios without campaign save/load. Scenario/editor assets and imported custom characters are content, not ongoing campaign checkpoint saves. Do not back up launcher profiles or Credential Manager.

Sources: [source 1](https://github.com/ProjectCeleste/Celeste.Launcher/blob/c7d798a4c1626c4d509de7d2f86f9e42617b38e4/CHANGELOG.md), [source 2](https://github.com/ProjectCeleste/Celeste.Launcher/blob/c7d798a4c1626c4d509de7d2f86f9e42617b38e4/Celeste_Launcher_Gui/Account/UserCredentialService.cs), [source 3](https://www.projectceleste.com/faq/), [source 4](https://forums.projectceleste.com/threads/can-we-finally-get-a-save-load-feature-in-offline-mode.4433/), [source 5](https://steamcommunity.com/sharedfiles/filedetails/?id=2025150284), [source 6](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml)

## red-eclipse — no-durable-progression

Catalog downloads v2.0.0 Windows ZIP even though marketing lists Linux. No native Linux save recipe inferred. Virtual official only.

Tagged source stores match scores in an in-memory savedstatsscores collection. Shutdown writes configuration; client writecfg writes accountname/accountpass to auth.cfg. Arena matches have no local campaign checkpoint to transfer. Maps and demos are user content, not campaign progression.

Sources: [source 1](https://github.com/redeclipse/base/blob/4117baee090baa71b0116599c415998aff9839c3/src/game/server.cpp), [source 2](https://github.com/redeclipse/base/blob/4117baee090baa71b0116599c415998aff9839c3/src/game/client.cpp), [source 3](https://github.com/redeclipse/base/blob/4117baee090baa71b0116599c415998aff9839c3/src/engine/main.cpp)

## regular-human-basketball — no-durable-progression

Steam app 661940 on Windows/macOS/Linux; virtual official only.

Developer press kit describes local/online basketball matches in six arenas, with no campaign or progression unlock system. This policy concerns durable game progression, not preferences, replay data or Steam achievements.

Sources: [source 1](https://www.powerhoof.com/press/sheet.php?p=Regular+Human+Basketball)

## relic-hunters-zero-remix — recipe-ready

Active Windows standard GOG/Steam Remix LocalAppData root; installed GOG 1205909172 package corroborates the save filename. Virtual official edition inherits. Native macOS and Wine/Proton prefixes remain unsupported; marketing labels do not activate them.

The installed GOG Remix data.win names RelicHuntersZero and saveData.ini. Ludusavi explicitly maps GOG 1205909172 and Steam 382490 to LocalAppData/RelicHuntersZero; Steam UFS confirms that root and INI files. Original source documents the combined progression/preferences serializer. Select the named saveData.ini rather than broad INI/DAT globs. This is a corroborated community rollout, not a claim of bytecode decompilation or gameplay testing.

Payload: `saveData.ini`. Backs up the standard Windows Remix progression file. Its language, input and display preferences are inseparable and return with a user-requested restore. Separate achievements, workshop data, credentials and other files are excluded. Restore with compatible game content. Native macOS and Wine prefixes are not covered.

Remaining requirement: Native macOS root remains unproven; Windows route is ready. Inseparable save preferences are explicitly disclosed, so no INI surgery is required.

Sources: [source 1](https://github.com/mventurelli/relichunterszero/blob/eeee89c8ebcee1af5fdbe7d5402179794d2701cd/imported/RelicHuntersZero-2/scripts/save_all/save_all.gml), [source 2](https://github.com/mventurelli/relichunterszero/blob/eeee89c8ebcee1af5fdbe7d5402179794d2701cd/imported/RelicHuntersZero-2/scripts/save_sync_read/save_sync_read.gml), [source 3](https://steamdb.info/app/382490/ufs/), [source 4](https://www.pcgamingwiki.com/wiki/Relic_Hunters_Zero), [source 5](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml)

## renegade-x — no-durable-progression

Windows Totem Arts launcher multiplayer route; virtual official only. Historical Black Dawn single-player is not this catalog edition.

Official multiplayer SDK and release trailer identify the installed multiplayer game. Match state is session state; SaveConfig concerns server configuration. Do not copy UDK settings or launcher account data. Existing renegade-x-prepare writer is retained.

Sources: [source 1](https://github.com/TotemArts/Renegade-X), [source 2](https://github.com/TotemArts/Renegade-X/blob/master/Development/Src/RenX_Game/Classes/Rx_Game.uc), [source 3](https://www.youtube.com/watch?v=MPjr-aitEyk)

## risk-of-rain-2 - recipe-ready

Windows external base game; real Alloyed Collective edition is Steam DLC app 2781620. Virtual official also reviewed.

Unique Steam MostRecent identity, base app 632360 profile root, owner metadata, account+edition storage, seven real main IPC routes and prelaunch/exit lifecycle are implemented. Real server route and synthetic restore-race tests passed. No account guessing or credential payload.

Standard Windows Steam profiles for the uniquely selected Steam account only. Embedded profile preferences return on restore. Credentials, Steam settings, game configuration and mod-managed saves are excluded. Alloyed Collective uses the base app namespace. Other stores and non-Windows runtimes are not covered.

Remaining release gate: Requires next signed launcher release and catalog apply; old clients fail closed. Main IPC/prelaunch/exit integration is complete and synthetic-tested.

## shadow-warrior-classic-complete — recipe-ready

Active Windows GOG DOSBox Twin Dragon slots only. The package marker can be at the executable directory or one parent above. Base/Wanton root slots await matched-root support; JFSW/SWP and custom DOSBox mounts are excluded. Virtual official inherits.

Marked standard Windows GOG DOSBox root now supports exact child dot. Filter includes base/Wanton root game?.sav and dragon/game?.sav. Synthetic restore preserves SW.CFG, DOSBox configuration and unrelated assets.

Payload: `game?.sav, dragon/game?.sav`. Backs up standard Windows GOG DOSBox base/Wanton and Twin Dragon campaign slots. Restore with matching episode and game version. Source-port saves, configuration, custom mounts, Windows VirtualStore and non-Windows runtimes are separate.

Sources: [source 1](https://github.com/jonof/jfsw/blob/befcdd01afe5151cac2f1dabf0a7256c42537284/src/save.c), [source 2](https://github.com/jonof/jfsw/blob/befcdd01afe5151cac2f1dabf0a7256c42537284/src/game.c), [source 3](https://www.gog.com/en/game/shadow_warrior_complete), [source 4](https://www.pcgamingwiki.com/wiki/Shadow_Warrior_Classic_Complete), [source 5](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml)

## slapshot-rebound — blocked

Windows Steam app 1173370; virtual official only.

Provider-managed online progress is supported by Oddshot policy and ranked-service documentation. PCGamingWiki and Ludusavi identify only HKCU/Software/Oddshot Games/Slapshot configuration, no file-save payload. The remaining unknown is practice highscore ownership, not a guessed LocalLow save folder: developer support identifies that folder as logs only.

Remaining requirement: Determine whether practice best scores are provider-side or specific PlayerPrefs registry values; no confirmed local progress file exists to select. If registry, supply a narrow typed value allowlist that excludes authentication/session fields rather than copying the whole registry key.

Sources: [source 1](https://store.steampowered.com/app/1173370/Slapshot_Rebound/), [source 2](https://oddshot.gg/privacy/), [source 3](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml), [source 4](https://www.pcgamingwiki.com/wiki/Slapshot%3A_Rebound), [source 5](https://steamcommunity.com/app/1173370/discussions/0/5568165891222545797/)

## soccer-brawl — blocked

Windows GOG game 1097533180; catalog accepts ROM socbrawl.zip or wrapper executable. Launcher routes ROM through RetroArch FBNeo. Virtual official only.

Managed RetroArch launch config sets system/config directories but does not pin savefile_directory or savestate_directory. User configuration and core/content sorting affect effective roots; the GOG wrapper is a separate runtime.

Remaining requirement: Resolve effective per-content/core savefile and savestate directories, or pin managed per-game directories and migrate explicitly. Establish FBNeo state/SRAM naming and wrapper contract. Never copy a shared RetroArch saves tree.

Sources: [source 1](https://www.gog.com/en/game/soccer_brawl), [source 2](https://docs.libretro.com/guides/change-directories/), [source 3](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml)

## sport-animals — no-durable-progression

Windows Steam app 3950190; virtual official only.

Developer describes five-minute lobby matches with animal customization and immediately available cosmetics. No campaign/unlock save is identified; Steam achievements remain provider-managed. Preferences and chosen appearance are outside progress-only backup scope.

Sources: [source 1](https://store.steampowered.com/app/3950190/Sport_Animals/)

## star-wars-fate-of-the-galaxy — recipe-ready

Active Windows portable package only: Knossos.NET.exe must be beside kn_portable. Virtual official inherits. Generic Knossos, mod-specific/custom user roots and native macOS/Linux launcher-only routes are not activated.

The developer migration instructions give the exact portable data/players root, confirmed by the installed portable directory. FSO source writes callsign.campaign.csg and callsign.json there. Pilot writer review finds no authentication password/token fields; voice_token_wait is a numeric voice timing setting, not a credential. Include both local pilot identity and campaign state, disclosing embedded preferences instead of editing binary sections.

Payload: `*.csg, *.json`. Backs up campaign CSG files and matching local pilot JSON files in the Windows portable package. These contain pilot, HUD, controls and gameplay preferences, which return on restore. Launcher accounts, tokens and configuration outside the pilot folder are excluded. Use compatible campaign versions. Generic Knossos, custom roots, mod-specific roots, macOS and Linux are separate.

Remaining requirement: Generic Knossos and native macOS/Linux installs need actual engine user-root/mod binding; the ready recipe is only the catalog Windows portable route. No binary section filter needed.

Sources: [source 1](https://github.com/scp-fs2open/fs2open.github.com/blob/4c53f58a60c4b7ce9a2a090dddd3a1db0ba238e5/code/pilotfile/csg.cpp), [source 2](https://www.moddb.com/games/fate-of-the-galaxy/downloads/fate-of-the-galaxy-release-windows), [source 3](https://www.moddb.com/games/fate-of-the-galaxy/downloads/fate-of-the-galaxy-release-mac), [source 4](https://www.moddb.com/games/fate-of-the-galaxy/downloads/fate-of-the-galaxy-release-linux)

## star-wars-galactic-battlegrounds-saga — recipe-ready

Active Windows standard Saga executable directory with battlegrounds_x1.exe marker. Original/CC saved matches only, not profile campaign-menu unlocks. Virtual official inherits; real Expanding Fronts uses its own x2 marker and .ga2 override. No VirtualStore, custom locations or non-Windows runtime recipes.

GOG shipped metadata proves Game working directory; installed original/CC executable strings prove savegame and .gam/.gax/.ga1 formats. PCGamingWiki, Ludusavi and Steam UFS agree on Game/SaveGame. EF source independently selects .ga2 in the same relative directory. Explicit x2 marker and edition override prevent inheriting base formats. Same-version restores are required, not assumed interchangeable.

Payload: `*.gam, *.gax, *.ga1`. Backs up saved original/Clone Campaigns matches in the standard Windows Saga package. Player option/profile files, multiplayer subfolders, recorded games and Windows VirtualStore locations are excluded. Load a restored match manually; profile campaign-menu unlocks are not included. Expanding Fronts uses a separate recipe. Restore with matching game version and content.

Remaining requirement: Windows standard writable package only; VirtualStore/custom locations and campaign-menu profile unlocks are excluded by notice. EF configurator-only roots without the x2 executable marker fail closed.

Sources: [source 1](https://github.com/rva2895/efpatch/blob/master/cheatdll/recbrowse.cpp), [source 2](https://github.com/rva2895/efpatch/blob/master/cheatdll/loadfilelist.cpp), [source 3](https://cdn.akamai.steamstatic.com/steam/apps/356500/manuals/Galactic_Battlegrounds_Manual.pdf?t=1462237510), [source 4](https://www.pcgamingwiki.com/wiki/Galactic_Battlegrounds), [source 5](https://steamdb.info/app/356500/ufs/), [source 6](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml)

## Integration and validation

See [exact parent/H handoff](cloud-completion-I.steam-handoff.md). H schema now accepts Steam selectors and exact ancestor child dot. Main IPC/prelaunch/exit integration is complete for Steam and verified roots; missing bindings fail closed. Old launcher selectors also fail closed. I2 stays a prepared proposal until signed launcher release and catalog apply.

Both wave schemas passed offline (10 + 2 operations). Latest focused run: 46 tests passed, including independent release tests, all three restore staging races, identity replacement at open/read, unsupported after-play compatibility, owner/account/edition isolation, and I/I2 recipe equality. Earlier broader catalog/native/ancestor run: 52 tests passed; legacy SaveData 28 and CloudSaves 14 checks passed. Real server transport contract: 2 tests passed. Final post-race regressions recorded in handoff.

Main/processes integration is complete. No pending, inventory, database, credentials or commits touched. Full launcher regression suite: 1,037 passed, zero failures; targeted ESLint passed.
