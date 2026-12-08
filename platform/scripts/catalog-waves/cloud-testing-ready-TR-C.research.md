# TR-C Testing/Ready cloud-save review

Parent-authenticated base fixes guards are null. Only launcherInstall.fixes is changed; no published-game evidence, runtime code, pending wave or database changes. Hyperdisc is included separately by group E, outside TR-C ownership. Source/synthetic verification only; not gameplay tested.

## ballisticng — recipe-ready

GOG located copy: actual executable-adjacent Unity package marker on Windows/Linux (including GOG game/ layout); macOS app-bundle ancestor marker. Only campaign/precision .sav recursively and Stats .bin. New Unix profiles require native-runtime. No external user profile.

- [Current UFS gameinstall rules include Campaign/*.sav recursive, Precision/*.sav recursive and Stats/*.bin.](https://api.steamcmd.net/v1/info/473770)
- [Windows/Linux install-relative saves and GOG Linux game/ packaging; settings are in separate Config tree.](https://www.pcgamingwiki.com/wiki/BallisticNG)
- [Independent manifest corroborates GOG/Steam Windows/Linux save roots separately from config.](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml)
- [macOS bundle Contents/Info.plist and Contents/MacOS/BallisticNG establish ancestor marker.](https://steamdb.info/depot/473776/)
- [Linux executable and adjacent BallisticNG_Data/Managed/Assembly-CSharp.dll.](https://steamdb.info/depot/473774/)
- [Windows executable and adjacent Unity Managed assembly marker.](https://steamdb.info/depot/473771/)
- [Developer says GOG/Steam receive same builds and local progress can transfer between installs.](https://store.steampowered.com/news/posts/?appids=473770&enddate=1740504542&feed=steam_community_announcements)

## initial-unity — recipe-ready

Authenticated route is Reborn V313, not original Scruffy Studios Initial Unity. Static native analysis resolves Documents/Initial Unity Reborn/Save.iusave; exact encrypted progress file copied opaque, no deserialization. Other platforms absent.

- [Official V313 Windows ZIP release and public download link.](https://initialunityreborn.com/download)
- [Bounded ZIP range extraction of GameAssembly.dll/global-metadata.dat; SaveManager loadSaveFile invokes Utils.getRootFolder then Save.iusave. All direct Add writer callers cover progression; preferences separate.](https://downloads.initialunityreborn.com/Initial-Unity-Reborn-latest.zip)
- [SpecialFolder value 5 is Personal/MyDocuments; matches native call argument.](https://learn.microsoft.com/en-us/dotnet/api/system.environment.specialfolder)

## librecorsa — provider-managed-with-local-gap

Optional LibreCorsa account sync manages career, best laps and race history. saves:false prevents unsafe Chromium profile copy; unsigned-in progress remains local and is not backed up by PlayBound. Route is native browser wrapper v0.3.0, not an ordinary JSON save directory.

Limitation/required follow-up: Anonymous local backup needs an origin-scoped Chromium localStorage/IndexedDB export-and-merge adapter, excluding driver key, cookies, account/session state and device settings. Existing filesystem/jsonFields selector cannot safely filter LevelDB; no whole-profile fallback. Account sync availability depends on current site build loaded by wrapper.

- [Desktop browser profile holds saves AND driver identity key; platform roots and sandbox variants documented.](https://docs.librecorsa.org/playing/downloads/)
- [Career localStorage key librecorsa.career; optional account cross-device sync.](https://docs.librecorsa.org/playing/driving/)
- [Provider synced save includes careers, history, best laps; device identity kept separate.](https://librecorsa.org/privacy)
- [Explicit synced-key allowlist vs device keys including bugesera.driverKey.](https://github.com/librecorsa/librecorsa/blob/0497b3c38d94a569b322bd4ec681db4a42922cac/src/lib/account/save-model.ts)
- [Career uses browser localStorage, not a standalone disk save file.](https://github.com/librecorsa/librecorsa/blob/0497b3c38d94a569b322bd4ec681db4a42922cac/src/lib/career/career-state.ts)

## richard-burns-rally-rally-sim-fans — recipe-ready

Windows native RSF install only; actual game exe or rsf_launcher child selects game root with RichardBurnsRally_SSE.exe marker. Root season slots only; require same named profile on restore. No .acm/.rbr/config credentials, no all-SavedGames copy.

- [Official guide documents season mode, launcher subdirectory, profiles and separate online account service.](https://rallysimfans.hu/rbr/downloads/dokumentum/RBR_instructions_2024.pdf)
- [ProfileFiles distinguishes SavedGames/pfNAME.rbr and .acm from *slot*_NAME.lsp season saves.](https://github.com/Jaizu/RBRInputManager/blob/a0709b50acbe365c963165c96f06b0e216e0e15d/src/RBRInputManager/Core/RbrInstallation.cs)
- [RBR profile contains in-game options; excluded from progress payload.](https://github.com/Jaizu/RBRInputManager/blob/a0709b50acbe365c963165c96f06b0e216e0e15d/src/RBRInputManager/Core/RbrProfileFile.cs)
- [Actual launch binary RichardBurnsRally_SSE.exe; source targets Rallysimfans installations.](https://github.com/Jaizu/RBRInputManager)

## blastlane-racers — blocked-runtime-selector

Steam 4398020 Windows only. Known payload is car_progress.json, trackTimes.json, training_progress.json and TimeTrial/Ghost/track_*.json within Users/SteamID64. Legacy unowned root and demo roots deliberately not selected.

Limitation/required follow-up: Coordinate reusable Steam selector for external LocalLow root with captured active account -> exact SteamID64 child (76561197960265728 + accountId), same prelaunch/manual owner scope and per-boundary revalidation. Existing steamAccount resolves only client/userdata/account/app/child. Do not use newest child, wildcard account directories or unowned legacy fallback.

- [Current UFS explicit WinAppDataLocalLow/High Mountain Games/Blastlane Racers/Users/{64BitSteamID} rules.](https://api.steamcmd.net/v1/info/4398020)
- [Independent display of exact owned roots/payload; both legacy and demo entries also exist.](https://steamdb.info/app/4398020/ufs/)
- [Durable car unlock/progression and time trials, Windows runtime.](https://store.steampowered.com/app/4398020/Blastlane_Racers/)

## bang-average-football — recipe-ready

Steam 2393770 native platforms. Three developer-confirmed story slots only; XDG_DATA_HOME honored on Linux; native-runtime gates Unix. Demo/custom tournament/editor payload not inherited.

- [Developer gives OS-specific game data roots.](https://www.ruairidx.com/bangaveragefootball/logs)
- [Developer identifies user_data/quest/q1.json and q2.json etc as story slots.](https://steamcommunity.com/app/2393770/discussions/0/4699035743124788972/)
- [Community confirms q1/q2/q3 slots and story data.](https://steamcommunity.com/app/2393770/discussions/0/4335356354422739829/)
- [Current cloud config has WinAppDataRoaming with MacAppSupport/LinuxXdgDataHome overrides; *.json recursive.](https://api.steamcmd.net/v1/info/2393770)

## bombanana — blocked-payload-ownership

Steam 4656000 native Windows/macOS; campaign progression exists, so not classified as stateless. Current UFS quota alone does not establish save API filenames or local root.

Limitation/required follow-up: Need actual shipped serializer or developer-confirmed exact progress filename/root and ownership for 4656000 Windows/macOS. Public cloud config has no filename list; no licensed local package at checked named standard Steam locations. Generic Unity/Unreal guesses and copying whole remote/profile folders are unsafe. No known selector gap until payload is established.

- [UFS maxnumfiles/quota only, no savefiles or root overrides; Windows/macOS launch targets.](https://api.steamcmd.net/v1/info/4656000)
- [SteamDB explicitly phrases userdata location as likely, not verified; insufficient payload proof.](https://steamdb.info/app/4656000/ufs/)
- [Campaign and Save Anytime establish durable progression but not ownership/path.](https://store.steampowered.com/app/4656000/BOMBANANA/)
- [Rejected: templated list of contradictory candidate Local/LocalLow/Roaming/Steam roots, no actual serializer evidence.](https://games-manuals.com/save-game-location-backup-installation/bombanana%21-4656000)
- [Rejected: claims unrelated app ID 2781200 rather than actual 4656000; cannot establish path.](https://pc.nkbgaming.com/de/saves/bombanana-save-file-location)

All listed real-edition examples in the task belong to other groups; no TR-C edition was inferred. Parent raw edition inventory is the final authority. Native Unix profiles require the upgraded launcher and an actual non-Windows executable. Recipes never infer Wine paths from platform marketing labels.

## Validation and exact wrapper follow-up

10/10 synthetic tests passed, including all eight active desktop profiles through real SaveData snapshot/restore. Current strict nested schema accepted all seven guarded operations. Tests verify missing markers, native-runtime gates, removal/revocation, excluded credentials/settings, and save-only null guards.

[LibreCorsa launcher-v0.3.0 source](https://github.com/librecorsa/librecorsa/blob/56b24070f38c4fd116aee8fa7ab07012eaabaa0a/launcher/README.md) confirms the exact installed wrapper mirrors the live game and proxies account API/cookies; link-code account sign-in is supported. Therefore optional provider sync is established for this route, not extrapolated from a newer wrapper. Anonymous local progress remains the explicitly disclosed adapter gap.

## Complete guarded coverage

All seven TR-C games now have guarded wave operations. Blastlane Racers and BOMBANANA explicitly set `saves:false` while their documented technical blockers remain unresolved; this does not claim either game lacks progression. Each still compares `launcherInstall.fixes` against authenticated null.
