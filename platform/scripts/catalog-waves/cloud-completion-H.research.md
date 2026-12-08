# Cloud completion H

All 13 assigned games and public editions reviewed. Twelve guarded operations: four local-save recipes, seven provider-managed exclusions, and the OmegA inheritance barrier. Two games have concrete resolver/ownership blockers. No catalog writes. Not gameplay tested.

## Rollout gates

Before activation release filtered saves, executable-marker selector and parent Windows.exe-on-non-Windows runtime guard. Hurry Curry native paths rely on explicit native install URLs, not marketing labels. No Windows/Wine prefix mapping is claimed.

Coupled preferences are intentionally disclosed for Hurry Curry and Hydorah. Separate settings and credentials remain excluded. Blocked parent games remain unchanged; OmegA explicitly opts out of parent engine inheritance. Virtual official editions inherit parent recipes; no virtual database rows are written.

## Validation

`node --test launcher/services/cloudCompletionH.test.js`: **11 passed, 0 failed**. Repository `parseWave` and `validateWaveValues`: **12 operations accepted**. Synthetic SaveData snapshot/restore tests cover every enabled game/platform profile, exclusions, XDG precedence, markers, symlinks, edition override and guard preservation. Test bytes are transport fixtures, not gameplay saves.

## Evidence method

GM8Decompiler v2.2.0 static data extraction only, then standard zlib decompression of GM81 resources to inspect persistence action names/arguments. Game never run. Installed executable matches official ZIP member SHA256. Decompiled project stays in temp, not redistributed.

Read installed PAK v9 index; extracted only selected unencrypted blueprint/config resources into temp. Checked GVAS class-name markers on existing save files, no player values copied. No game or installer run.

Git/Windows OS TLS transport resolved the initial HTTP/TLS barriers without disabling certificate verification. Those failed fetches are not outstanding blockers. The JSON companion contains all captured public install/edition values, hashes, static symbols and precise root precedence.

## hawken-hawkening

provider-managed � Windows MSI; no native macOS/Linux route.

Current Hawakening is the community multiplayer service, distinct from the earlier offline revival. Official custom server infrastructure plus independent GamesRadar reporting of provider-controlled progression/wipes support provider-managed classification. Installed launcher contains bearer-auth API integration; local credentials, logs and configs are deliberately excluded.

Virtual official inherits parent; no synthetic edition row is written.

Evidence: [source 1](https://hawakening.com/), [source 2](https://www.gamesradar.com/games/fps/after-the-official-revival-of-a-cult-classic-mech-fps-spent-a-year-getting-skewered-by-mostly-negative-steam-reviews-fans-have-relaunched-the-old-game-themselves/).

## hurry-curry

recipe � Native Windows, macOS, Linux URLs; browser outside desktop scope.

Tagged client profile stores tutorial ingredient completion together with appearance, last server and onboarding flags. Sync only profile; separate settings.json is excluded. URL input regex accepts only host/port and ws/wss, not userinfo/query tokens. Server scoreboards are not client progress.

Virtual official inherits parent; no synthetic edition row is written.

Godot OS.get_data_dir, not user://. Windows APPDATA; macOS HOME/Library/Application Support; Linux absolute XDG_DATA_HOME else HOME/.local/share. No existing-directory probe. No HOME/APPDATA-less current-directory fallback.

Evidence: [source 1](https://codeberg.org/hurrycurry/hurrycurry/src/tag/v3.1.1/client/system/profile.gd), [source 2](https://codeberg.org/hurrycurry/hurrycurry/src/tag/v3.1.1/client/gui/menus/entry.gd), [source 3](https://codeberg.org/hurrycurry/hurrycurry/src/tag/v3.1.1/client/gui/menus/main/play.gd), [source 4](https://codeberg.org/hurrycurry/hurrycurry/src/tag/v3.1.1/server/src/scoreboard.rs), [source 5](https://raw.githubusercontent.com/godotengine/godot/4.6-stable/platform/windows/os_windows.cpp), [source 6](https://raw.githubusercontent.com/godotengine/godot/4.6-stable/platform/macos/os_macos.mm), [source 7](https://raw.githubusercontent.com/godotengine/godot/4.6-stable/platform/linuxbsd/os_linuxbsd.cpp).

## hydorah

recipe � Windows original freeware ZIP only; no native paths.

Exact official ZIP and installed executable SHA256 agree: 23ebda873c3d001c00449bedfb201ad68000b9c5c8004c9156ceaafe1345994e. Static GM8.1 resource extraction identifies savegame (campaign) and key_config.ini (achievements/secrets plus coupled controls/display). Sync these two exact files only; no Super Hydorah path.

Virtual official inherits parent; no synthetic edition row is written.

Limit: Campaign save contains runtime state; coupled preferences intentionally disclosed. No standalone engine highscore file path invented.

Evidence: [source 1](https://locomalito.com/games/hydorah), [source 2](https://locomalito.com/files/hydorah.zip), [source 3](https://github.com/OpenGMK/GM8Decompiler/releases/tag/v2.2.0).

## hypersomnia

provider-managed � Native Windows ZIP, macOS DMG, Linux AppImage.

Ranked results/MMR are reported to the official service. Explicit saves:false avoids syncing private keys, settings, demos and editor projects as progression. User-created maps/projects are excluded from this progress-only task.

Virtual official inherits parent; no synthetic edition row is written.

Evidence: [source 1](https://hypersomnia.io/privacy), [source 2](https://raw.githubusercontent.com/TeamHypersomnia/Hypersomnia/master/src/all_paths.h).

## marvel-snap

provider-managed � Windows Steam route; mobile outside desktop scope.

Account progress is recovered/linked through publisher service; no account tokens, caches or preferences copied. Guest recovery still requires publisher support; this is not a local guest-account backup.

Virtual official inherits parent; no synthetic edition row is written.

Evidence: [source 1](https://marvelsnap.helpshift.com/hc/en/3-marvel-snap/faq/382-things-to-watch-out-for-this-june-10th/?p=ios).

## medal-of-honor-retro-remake

recipe � Windows installer 1.1 / MOHRR_v11.1.exe only.

Installed MOH pak identifies SG_Base mission-state class and SG_Stats aggregate progression class. Existing save metadata confirms MSN1LVL1.sav=SG_Base_C and Stats.sav=SG_Stats_C under LOCALAPPDATA/MOH/Saved/SaveGames; Settings.sav=SG_Settings_C is excluded. Shipped mission assets use MSN digit/LVL digit names. No installed files modified.

Virtual official inherits parent; no synthetic edition row is written.

Limit: Only shipped MSN?LVL? mission slots plus Stats; unknown future/custom slot schemes excluded. Publisher warns v1.0/v1.1 state incompatibility. Windows runtime only.

Evidence: [source 1](https://www.moddb.com/games/medal-of-honor-retro-remake/downloads/medal-of-honor-retro-remake-final-release).

## metal-slug-awakening

provider-managed � HaoPlay Windows miniloader; Android/iOS outside desktop scope.

Publisher requires third-party account and region/server registration for the live service. Disable launcher file syncing; do not copy authentication or anti-cheat data. No promise of account transfer between regions/providers. Unrelated Metal-Slug-Remake GitHub link is not evidence.

Virtual official inherits parent; no synthetic edition row is written.

Evidence: [source 1](https://store.steampowered.com/app/2963870/Metal_Slug_Awakening/), [source 2](https://store.steampowered.com/news/posts/?enddate=1720861257&feed=steam_community_announcements).

## once-human

provider-managed � Windows Steam route only.

Publisher consolidates progression/assets on server accounts and handles asset recovery. Local caches and controls are excluded. Account/region/character restrictions continue to apply.

Virtual official inherits parent; no synthetic edition row is written.

Evidence: [source 1](https://www.oncehuman.game/news/update/20250321/40780_1221215.html).

## openarena

blocked � 0.8.8 Windows-selected ZIP; native marketing labels do not prove selected runtime.

Progress cvars confirmed; standard Windows community root is APPDATA/OpenArena/baseoa/q3config.cfg. Do not synchronize the full executable config with arbitrary archived data. Native labels do not establish the selected runtime; Windows/Wine guard is release-gated.

Official virtual inherits unchanged parent; persisted openarena/omega receives guarded saves:false. Windows omega.exe route only; no native root inferred.

Technical requirement: Actual ownership blocker: archived single-player cvars share q3config.cfg with executable binds and arbitrary archived user variables (including player-added passwords). A whole-config transfer cannot guarantee credential exclusion. Need allowlisted g_spScores1..5/g_spAwards/g_spVideos projection plus merge restore; settings coupling alone is no longer a blocker. OmegA has its own engine/config identity and remains explicitly excluded until independently verified.

Evidence: [source 1](https://raw.githubusercontent.com/OpenArena/gamecode/main/code/q3_ui/ui_gameinfo.c), [source 2](https://raw.githubusercontent.com/OpenArena/gamecode/main/code/q3_ui/ui_main.c), [source 3](https://www.moddb.com/mods/openarena-omega/downloads/omega-341), [source 4](https://openarena.fandom.com/wiki/Command_console), [source 5](https://openarena.fandom.com/wiki/FAQ).

## openciv3

blocked � v0.3-dutch-2 Windows asset selector; native labels not sufficient.

Tagged Civ3FileDialog saves user-selected .json files via filesystem dialog rooted at Util.Civ3Root plus caller-relative path. GamePaths writable config directory is not evidence for save directory. Preserve openciv3-display.

Virtual official inherits parent; no synthetic edition row is written.

Technical requirement: Exact root precedence is C7.ini [locations] civ3InstallDir, then CIV3_HOME, then Windows HKLM Civ3 install_path, then first Steam common child containing civ3id.mb, then /civ3/path/not/found. Dialog defaults to that root/Conquests/Saves but permits arbitrary destinations. Existing save resolver cannot parse this external installation ownership or a chosen directory; a fixed OpenCiv3-relative path would silently miss real saves. Need configured-root or user-selected-folder capability with confinement; no whole-home JSON search.

Evidence: [source 1](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/C7/UIElements/Civ3FileDialog.cs), [source 2](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/C7/GamePaths.cs), [source 3](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/C7Engine/SaveManager.cs), [source 4](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/C7/Util.cs), [source 5](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/C7/Game.cs), [source 6](https://raw.githubusercontent.com/C7-Game/OpenCiv3/v0.3-dutch-2/QueryCiv3/Civ3Location.cs).

## outrun

recipe � Native Windows installed package and native Linux v5.0-Linux; macOS disabled.

Windows installed Outrun.exe uses nine flat Resources/Score/scores{Easy,Normal,Hard}{Low,Medium,High}.txt files; Linux v5.0-Linux uses 27 files beneath mode directories. Both exact layouts verified independently. Preserve outrun-window-size and exclude Resources/Settings/Settings.txt. Not Cannonball.

Virtual official inherits parent; no synthetic edition row is written.

Limit: External Windows route can install other versions; this recipe selects only the observed flat score names. Future Windows mode-directory builds need review. Runtime guard must ship before rollout.

Evidence: [source 1](https://github.com/ZgzInfinity/OutRun/releases/tag/v5.0-Linux), [source 2](https://raw.githubusercontent.com/ZgzInfinity/OutRun/v5.0-Linux/src/Score/Score.cpp), [source 3](https://github.com/ZgzInfinity/OutRun/releases/download/v5.0-Linux/outrun-5.0-linux.zip).

## palia

provider-managed � Windows Steam route only.

Official support ties progress to linked account. Explicit saves:false avoids syncing settings/authentication. Unlinked accounts require official linking/support; not a local-account recovery feature.

Virtual official inherits parent; no synthetic edition row is written.

Evidence: [source 1](https://support.palia.com/hc/en-us/articles/38110295672724-How-to-Utilize-Cross-Platform-Play-in-Palia).

## pinball-fx

provider-managed � Windows Steam app 2328760 only.

Official store declares Steam Cloud. Defer to Steam rather than duplicate account-keyed saves or mixed preferences. Does not cover other storefronts, disabled Steam Cloud or guarantee provider conflict recovery.

Virtual official inherits parent; no synthetic edition row is written.

Evidence: [source 1](https://store.steampowered.com/app/2328760/Pinball_FX/).
