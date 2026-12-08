# Testing/Ready cloud-save review: TR-E

Reviewed December 7, 2026 (America/Chicago). **Prepared only; not applied.** Five guarded operations, six native platform profiles, ten games reviewed. Hyperdisc is included. Source and synthetic validation only; not gameplay tested.

## Prepared recipes

- **UnMech3:** Windows, native macOS/Linux; exact `campaignProfile.json` under Unity `Mech3org/UnMech3`. Offline salvage/economy/loadout only, not an in-mission snapshot. Separate settings, keymaps, online profile and server-session data excluded. Default roots only; legacy Mac roots and Wine excluded.
- **Hyperdisc Arena:** official v0.2.13 build `c0d480f`; Windows, native macOS/Linux; exact `story.cfg`, `league.cfg`, `tutorial.cfg` under Godot `app_userdata/HyperDisc Arena`. Settings, auth and mixtape data excluded. Web/editor/custom roots and Wine excluded.

Mac/Linux directories are gated by `requires:native-runtime`; a matching launcher build is required. No runtime or schema changes are needed. All five operations set only `launcherInstall.fixes` with parent-confirmed `expected:null`, containing only `saves`.

## Outcomes and remaining limits

### unmech3

**prepared-recipe-partial** — Offline campaign salvage/economy/loadout profile only, not an in-mission snapshot. Original MW3/Pirates Moon saves are different engines. Preserve game/language/content compatibility. Default Unity roots only; legacy Mac Unity roots, custom/relocated roots, Wine and server sessions excluded. Native Mac/Linux wrappers require a matching launcher build. No real editions in parent inventory.

Official homepage links the exact Win ZIP and Mac/Linux tar.gz routes confirmed by parent. All three archives were downloaded and listed; only metadata and Assembly-CSharp.dll were parsed, never executed. Unity 2022.1.25f1 PlayerSettings: companyName Mech3org, productName UnMech3. Windows bundleVersion 0.51.5; Mac Info.plist 0.51.4, com.Mech3org.UnMech3. Assemblies have different hashes, so each was separately decoded. SalvageProfile.get_salvageProfile_campaign reads Application.persistentDataPath + /campaignProfile.json. Save writes that file through JsonUtility.ToJson(this,true) and File.WriteAllText. get_currentProfile chooses onlineProfile when networked and campaignProfile otherwise. Serialized profile fields: fileName, pilotName, salvages. Salvage fields: factionIndex, entriesRaw, userMechList, userMechListFun, battleValue, cBills. No account/auth field in these structures. Settings/keymaps and online profile are separate files. NetBench lastsession serializes server/client history and is intentionally excluded. Selected roots: Windows %USERPROFILE%/AppData/LocalLow/Mech3org/UnMech3; macOS %HOME%/Library/Application Support/Mech3org/UnMech3; Linux %XDG_CONFIG_HOME%/unity3d/Mech3org/UnMech3 (default ~/.config). Exact one-file allowlist.

Sources: [](https://unmech3.org/), [UnMech3_Stable_Win.zip](https://unmech3.org/Release/UnMech3_Stable_Win.zip), [UnMech3_Stable_Mac.tar.gz](https://unmech3.org/Release/UnMech3_Stable_Mac.tar.gz), [UnMech3_Stable_Nix.tar.gz](https://unmech3.org/Release/UnMech3_Stable_Nix.tar.gz), [Application-persistentDataPath.html](https://docs.unity3d.com/2022.1/Documentation/ScriptReference/Application-persistentDataPath.html)

### hyperdisc-arena

**prepared-recipe** — Official native desktop Windows/macOS/Linux v0.2.13. Browser IndexedDB, editor/custom user-dir exports, modified application name and Wine are not selected. Native Mac/Linux require matching launcher build. Earlier Hyperdisc exclusion was soundtrack-only and is superseded by explicit all-Testing/Ready scope. No real editions in parent inventory.

Public latest-build release and main tree both resolve to c0d480f39103a0bb3d43f27d6861eb58193b13bd; release identifies c0d480f and ships HyperDiscArena-windows.zip, HyperDiscArena-linux.zip, HyperDiscArena-macos.zip. Parent authenticated catalog confirms v0.2.13 and matching asset patterns. Pinned project.godot config/name="HyperDisc Arena", config/version="0.2.13", no custom user-dir override. Official Godot mapping yields Windows %APPDATA%/Godot/app_userdata/HyperDisc Arena; macOS ~/Library/Application Support/Godot/app_userdata/HyperDisc Arena; Linux %XDG_DATA_HOME%/godot/app_userdata/HyperDisc Arena. main.gd _save_story writes only story fighter/round/order to story.cfg; _award_story writes league wins to league.cfg. tutorial.gd writes tutorial version/next_lesson to tutorial.cfg. These contain progress, not credentials. settings.gd persists settings.cfg separately; mixtape.gd persists mixtape.cfg and mixtape_cache separately. playbound_api.gd handles bearer tokens outside the three progress writers. Exact three-file allowlist excludes every other file and nested lookalikes.

Sources: [project.godot](https://github.com/RyShoe8/hyperdisc-arena/blob/c0d480f39103a0bb3d43f27d6861eb58193b13bd/project.godot), [main.gd](https://github.com/RyShoe8/hyperdisc-arena/blob/c0d480f39103a0bb3d43f27d6861eb58193b13bd/scripts/game/main.gd), [tutorial.gd](https://github.com/RyShoe8/hyperdisc-arena/blob/c0d480f39103a0bb3d43f27d6861eb58193b13bd/scripts/game/tutorial.gd), [settings.gd](https://github.com/RyShoe8/hyperdisc-arena/blob/c0d480f39103a0bb3d43f27d6861eb58193b13bd/scripts/game/settings.gd), [mixtape.gd](https://github.com/RyShoe8/hyperdisc-arena/blob/c0d480f39103a0bb3d43f27d6861eb58193b13bd/scripts/game/mixtape.gd), [playbound_api.gd](https://github.com/RyShoe8/hyperdisc-arena/blob/c0d480f39103a0bb3d43f27d6861eb58193b13bd/scripts/net/playbound_api.gd), [latest-build](https://api.github.com/repos/RyShoe8/hyperdisc-arena/releases/tags/latest-build), [data_paths.html](https://docs.godotengine.org/en/stable/tutorials/io/data_paths.html)

### cityrt

**prepared-opt-out-web-client** — Windows and both Mac desktop routes remain explicit saves:false; no Linux-native route inferred. This does NOT claim no durable cities or universal provider cloud synchronization. Mac DMGs were not executed or separately extracted; no Mac filesystem payload is asserted.

Parent authenticated route: Windows EXE and Mac/Intel DMGs, version1.0.0, exeHint CityRT. Existing official Windows static extraction re-read: app.asar SHA256 79b6eb652b55662aa218707a7d1bbe3bc3e6d5ca51a4d906664c27ce38f4076c contains only main.js, offline.html, package.json. main.js declares a remote-site desktop shell, loads https://cityrt.com, and implements Google/Telegram/browser sign-in with session cookies. It has no native city-file writer. The remote game/account implementation is not an install-relative save directory. Fresh website and deployed index-DObb3E2S.js/main-CBHBNhWf.js fetched with normal Windows TLS. Public module contains account, auth, payment and UI-localStorage paths. No credential-free desktop city export/root was established. No authenticated API requests were made.

Technical requirement: A file-copy recipe cannot select a browser-origin city object inside Electron storage without mixing session/auth data. Need documented game export/import or an origin-scoped persistence bridge bound to active city/account with credential-free payload. Whole Electron profile, cookies and LevelDB are excluded.

Sources: [](https://cityrt.com/en/), [CityRT-Windows.exe](https://cityrt.com/download/CityRT-Windows.exe), [index-DObb3E2S.js](https://cityrt.com/assets/index-DObb3E2S.js), [main-CBHBNhWf.js](https://cityrt.com/assets/main-CBHBNhWf.js), [soundtracks-remaining-4.research.json](platform/scripts/catalog-waves/soundtracks-remaining-4.research.json)

### baseball-9

**prepared-opt-out-store-runtime** — Current catalog external Google Play Games Windows route. Apple mobile compatibility is not a catalog-installed native Mac save contract; no Linux route. Progress exists; saves:false prevents guessing or copying a virtual disk/profile.

Parent authenticated external route targets Google Play Games PC listing us.kr.baseballnine; it does not select a native Windows campaign executable. Official Google listing confirms Windows Google Play Games requires virtualization and supports offline play; its generic seamless-sync claim carries "Might not be available for this game". Therefore guaranteed provider save synchronization is not asserted. Official Apple listing describes the same mobile app, offline roster/league progression and developer support via DATA ID. This is not evidence of a portable credential-free Mac save file. Developer website fetch returned a JavaScript cookie gate; no gate bypass attempted.

Technical requirement: No proven credential-free campaign payload or supported export bound to the selected Google Play Games app/account. Launcher does not bind guest app filesystem/process lifetime. Need documented app export or supported per-app storage bridge and exact payload separation; do not copy emulator disks, account databases or a whole app container.

Sources: [details?id=us.kr.baseballnine](https://play.google.com/pc-store/games/details?id=us.kr.baseballnine), [id1340866223](https://apps.apple.com/us/app/baseball-9/id1340866223), [](https://www.playussoft.com/)

### steel-legions

**prepared-provider-managed-progress** — Official Windows online client only; no native Mac/Linux campaign path inferred. Explicit saves:false applies to client progression backups. This is a provider policy, not proof every cached byte is ephemeral; settings/login/cache are excluded.

Parent authenticated official CDN installer route; parent confirms fixes:null. Current official FAQ describes account-based massively multiplayer missions and durable machine upgrades, common browser/desktop online service and automatic streamed content updates. Official page exposes account registration/login through Splitscreen account service; Windows client is access to that online game. No offline campaign/export contract is documented. Provider-owned machine/gear/rank progression is not reconstructed by copying client settings/cache.

Sources: [](https://steellegions.com/en/faq/), [](https://steellegions.com/en/account/), [](https://splitscreen-games.com/en/games/steel-legions/)

### battle-drones

**reviewed-outside-launcher-browser** — Browser route on desktop browsers; no installer/fixes object in authenticated feed. No catalog mutation or broad browser-profile copy. A future browser integration must export/import only the origin/key through its schema and preserve other keys.

Identity is simonw/battledrones, not the unrelated battledrones.io shooter. Official source pinned ca4f13b36013e1980289046e731a295d2bf02a3e. src/game/career.ts explicitly reads/writes localStorage key battledrones.career with XP, ranks, medal counts, stars and daily-op records; match settlement persists it. There IS durable browser progression; no native save directory or no-progression claim. src/game/restore.ts restores in-memory replay world state, not a filesystem campaign root.

Sources: [career.ts](https://github.com/simonw/battledrones/blob/ca4f13b36013e1980289046e731a295d2bf02a3e/src/game/career.ts), [restore.ts](https://github.com/simonw/battledrones/blob/ca4f13b36013e1980289046e731a295d2bf02a3e/src/game/restore.ts)

### bigboard

**reviewed-outside-launcher-browser** — Browser-only route; no launcher installer/fixes in authenticated feed. No mutation; desktop browser sessions remain outside native SaveData sync.

Official about page establishes browser tables, direct peer communication and relay fallback, without an install. Current homepage/privacy source includes browser-local settings and optional account details; this does not establish a native campaign file. No claim that every game has no durable progress. Browser local state and peer match state cannot be safely mapped to a whole browser folder.

Sources: [about](https://bigboard.games/about), [](https://bigboard.games/), [privacy](https://bigboard.games/privacy)

### property-rush

**reviewed-outside-launcher-browser** — Browser-only route with no launcher fixes. No mutation; reconnect/session cookies must not be copied as progress. No unsupported assertion that server sessions never persist.

Identity is Boardit Highroad / Property Rush at playboardit.com/play/highroad, not similarly named mobile games. Official about page and fresh deployed public chunks reviewed. Deployed code has local settings/tutorial keys, account-dependent data and boardit cookie-jar handling; some bundled persistence belongs to other Boardit games (e.g. trivia best scores), so it is not assigned to Highroad. No native install save namespace was found or invented.

Sources: [highroad](https://playboardit.com/play/highroad), [about](https://playboardit.com/about)

### zeldamon

**reviewed-outside-launcher-browser-export** — Browser-only; no launcher fixes or filesystem recipe. Official transfer UI is the verified portability route. Do not claim PlayBound auto-sync; do not copy localStorage databases or arbitrary Downloads files.

Current official src/save.js uses localStorage key hyrule-green-save; a week-unplayed expiry exists. Source includes ownership/co-op handling; this is not a disk save directory. src/save_transfer.js explicitly exports/imports ZDM1 codes or zeldamon-save.json via user-selected download/upload. Host snapshot export and co-op guest restrictions are handled by the game. Export filename is not proof of a fixed Downloads save root.

Sources: [save.js](https://zeldamon.pages.dev/src/save.js), [save_transfer.js](https://zeldamon.pages.dev/src/save_transfer.js)

### no-one-lives-forever-browser

**reviewed-outside-launcher-browser-provider-sync** — Browser-only, no installed save recipe or catalog mutation. Provider cloud works only under the documented sign-in path; guest IndexedDB is not native SaveData. Original desktop edition must not inherit this relationship.

Official current page documents email sign-in to retain saves across devices. Fresh deployed play/saves.js mirrors virtual Save files and client save index into IndexedDB nolf-saves, object store files. Signed-in saves are also synchronized through provider /api/saves; guest saves remain browser local. localStorage nolf-progress tracks reached levels. No authenticated endpoints were called. Original retail NOLF filesystem paths do not apply to this port.

Sources: [](https://playnolf.com/), [saves.js](https://playnolf.com/play/saves.js)

## Validation

**10 focused tests passed, zero failures**: six actual SaveData snapshot/restore/safety-undo roundtrips, exact payload counts, unrelated preferences/auth/other-edition preservation, browser no-operation scope, three explicit policy checks, native-runtime rejection, XDG defaults/custom/invalid overrides, and edition opt-out merge behavior. **Five operations passed strict catalog + launchFixes Zod validation.** No gameplay restore tests, DB writes, pending changes or commits.

Source URLs, byte sizes, SHA-256 hashes, actual UTC receipt timestamps, all three UnMech3 assembly methods, and source-access failures/recoveries are retained in `cloud-testing-ready-TR-E.research.json`. No real editions for these ten games occur in the parent authenticated inventory.
