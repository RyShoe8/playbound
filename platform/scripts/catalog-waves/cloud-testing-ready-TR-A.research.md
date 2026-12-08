# TR-A Testing/Ready cloud-save review

Four source-reviewed Windows recipes; six explicit save opt-outs; Castlevania receives no operation because it has no installer. No database writes, game execution, personal-save inspection or gameplay testing. All operations use authenticated null guards and dotted fixes fields only.

Metal Slug follows the publisher flat cloud unit and may include port configuration; it is not advertised as progress-only. Other configured profiles select campaign payloads only. All native Mac/Linux and Wine paths remain disabled. Filtered recipes require a launcher with filtered SaveData support.

## resident-evil

source-reviewed-recipe: GOG Windows SAVE payload. Install root is the located GOG game root; no registry preferences.

Sources: [re-cloud](https://remote-config.gog.com/components/galaxy_client/clients/57018544927160270?component_version=2.0.0), [re-manifest](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml).

## resident-evil/shattered

source-reviewed-recipe: v0.1.10 FileSaveSlotStore uses AppContext.BaseDirectory/SHATTERED_SAVE and savedat{slot}.Shattered. Actual repository callers pass no custom directory. Independent of the owned base game.

Sources: [shattered-release](https://github.com/Depmify/Resident-Evil-SHATTERED/releases/tag/v0.1.10), [shattered-source](https://github.com/Depmify/Resident-Evil-SHATTERED/tree/01cefb9d90217c0f2f8b70a5426ec9e241ecbb03).

## wing-commander-35th-anniversary-edition

source-reviewed-recipe: Primary GOG enhanced Windows play task and both enhanced Secret Missions binaries use Saved Games/Origin Systems/Wing Commander 1 and SAVEGAME.WLD. DOS and WCAT alternate launch tasks are excluded.

Sources: [wc-local](https://www.gog.com/en/game/wing_commander_1_35th_anniversary), [wc-cloud](https://remote-config.gog.com/components/galaxy_client/clients/60124113770765404?component_version=2.0.0), [wc-steam](https://steamdb.info/app/1996640/ufs/).

## metal-slug

source-reviewed-recipe: DotEmu Windows port: GOG cloud location and publisher Steam UFS agree on LOCALAPPDATA/mslug1; Steam specifies flat * (four-file quota). This deliberately follows the publisher cloud unit, including any coupled port configuration; it is not a progress-only field claim.

Sources: [ms-cloud](https://remote-config.gog.com/components/galaxy_client/clients/49996532711921300?component_version=2.0.0), [ms-steam](https://steamdb.info/app/366250/ufs/), [ms-pcgw](https://www.pcgamingwiki.com/wiki/Metal_Slug).

## resident-evil-containment

blocked-explicit-opt-out: Blocked: v1.3 ZIP proves Data/savedata/episode0..4; REC.exe proves savedat%d.dat and wrapper selects mod_ep0..4. Episode archive SavePath manifests were not extracted, so directory scaffolding is not proof of the active save destination. Need each shipped mod_epN.7z manifest SavePath, then use marker-bound Data/savedata episode filters. No further download pending.

Sources: [containment](https://www.moddb.com/mods/resident-evil-containment/downloads/resident-evil-containment), [rebirth-manifest](https://github.com/Gemini-REbirth/RE1-Mod-SDK/wiki/Manifest-file).

## resident-evil/bio-crisis

blocked-explicit-opt-out: Blocked: cached 1.2 package proves default SAVE next to executable, savedat*.dat/sbattle.dat/clears.dat; live author download is now 1.26, not inspected. Assets.Path and Save.Path are configurable. Need selected-version package confirmation and a bounded effective INI path resolver (with default/absolute/relative ownership validation), rather than syncing an obsolete default or inheriting GOG saves.

Sources: [bio-crisis](https://www.moddb.com/mods/resident-evil-bio-crisis/downloads/bio-crisis).

## wing-commander-35th-anniversary-edition/wing-commander-rtx

blocked-explicit-opt-out: Blocked: static 2026-12-04 package proves owned-base import to data/WC1 and SAVEGAME.WLD name, but not complete effective save-root selection for every imported campaign. Need write-call/source mapping from shipped build to exact imported GAMEDAT destination and wrapper runtime arguments. No enhanced base-root inheritance.

Sources: [rtx-manual](https://www.wingcommanderrtx.com/manual/), [rtx-local](https://wingcommanderrtx.com/download/Wing-Commander-RTX.zip).

## wing-commander-35th-anniversary-edition/wing-commander-reloaded

blocked-explicit-opt-out: Blocked: actual Unity IL2CPP package identifies WorldRoot/WCReloaded and pilot save-folder types; literals include savegame.wc2/so1/so2 and .folder.json but do not prove their effective destination or WC1 payload. Need pilot-folder selection/serialization call mapping or an explicit bounded ownership resolver. Do not confuse this Unity edition with the unrelated SDL wc1-re port or inherit enhanced saves.

Sources: [reloaded](https://wingcomreloaded.itch.io/wingcommander1reloaded), [reloaded-local](https://wingcomreloaded.itch.io/wingcommander1reloaded).

## shock-troopers

blocked-explicit-opt-out: Blocked: Windows DotEmu root LOCALAPPDATA/shocktro is confirmed by publisher GOG cloud and community manifest, but no exact progress payload or separable-settings filenames were established. Need shipped serializer/filename evidence or an exact publisher flat-file allowlist. Root-wide copying is not enabled on root evidence alone.

Sources: [shock-cloud](https://remote-config.gog.com/components/galaxy_client/clients/49845890570543093?component_version=2.0.0), [shock-pcgw](https://www.pcgamingwiki.com/wiki/Shock_Troopers).

## last-resort

blocked-explicit-opt-out: Blocked: selected GOG Code Mystics Windows port has cloud disabled and no declared cloud locations. Not provider-managed. No inspected Last Resort package establishes progress filenames; another Code Mystics title is not sufficient ownership proof. Need this title's static save writer and generated payload mapping; do not borrow Data/~savegame.bin from Super Sidekicks or use a broad Data copy.

Sources: [last-cloud](https://remote-config.gog.com/components/galaxy_client/clients/57009749226997393?component_version=2.0.0), [last-store](https://www.gog.com/en/game/last_resort).

## castlevania-simons-destiny

no-operation-no-install-route: Parent authenticated admin review: no configured installer; absent from launcher feed. GZDoom IPK3 alone cannot establish launched executable, engine version, user directory or save compatibility. Need a separately authorized installer route and effective GZDoom save-root context. Do not instantiate launcherInstall merely to add saves.

Sources: [simons-destiny](https://batandy.itch.io/simonsdestiny).

## Evidence receipts

- [re-cloud](https://remote-config.gog.com/components/galaxy_client/clients/57018544927160270?component_version=2.0.0): GOG product 1580232252, Windows build 59172465945261369; enabled cloud location <?INSTALL?>/SAVE.
- [re-manifest](https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml): Resident Evil exact Windows <base>/SAVE/savedat*.dat and <base>/SAVE/savedata; separate registry configuration excluded.
- [shattered-release](https://github.com/Depmify/Resident-Evil-SHATTERED/releases/tag/v0.1.10): Static official ZIP: 60124105 bytes, SHA256 53985f4416b5c818f0f0b4f4939707a1aa70b7c37566da61c0f3aaaa4fd39add. Bundled Shattered.RE1.dll FileSaveSlotStore constructor/SlotPath; Re1SaveRepository call sites pass default directory. No executable run.
- [shattered-source](https://github.com/Depmify/Resident-Evil-SHATTERED/tree/01cefb9d90217c0f2f8b70a5426ec9e241ecbb03): INSTALL documentation places Launcher.exe/SHATTERED.exe together and selects existing owned base assets. Slot storage established separately by static managed IL, not assumed from base path.
- [wc-local](https://www.gog.com/en/game/wing_commander_1_35th_anniversary): Licensed D:/GOG/Wing Commander I 35th Anniversary Edition: goggame-1455015764.info primary task Kilrathi_Saga/WC_wcdx_Enhanced.exe; SM1/SM2 enhanced siblings. All three binaries contain Origin Systems\Wing Commander 1 and SAVEGAME.WLD. Only static package files inspected.
- [wc-cloud](https://remote-config.gog.com/components/galaxy_client/clients/60124113770765404?component_version=2.0.0): GOG cloud is disabled, but configured location is <?SAVED_GAMES?>/Origin Systems/Wing Commander 1. This is root corroboration, not provider-managed status.
- [wc-steam](https://steamdb.info/app/1996640/ufs/): Publisher UFS mirror: WinSavedGames/Origin Systems/Wing Commander 1, recursive SAVEGAME.WLD. Separate DOS, Kilrathi_Saga and WCAT install-relative entries are not conflated.
- [ms-cloud](https://remote-config.gog.com/components/galaxy_client/clients/49996532711921300?component_version=2.0.0): Product1136471182 build50190465255972503: enabled cloud, LOCALAPPDATA/mslug1.
- [ms-steam](https://steamdb.info/app/366250/ufs/): Publisher UFS mirrored: WinAppDataLocal, mslug1, pattern *, maxnumfiles4. Exact flat publisher payload, not guessed filenames.
- [ms-pcgw](https://www.pcgamingwiki.com/wiki/Metal_Slug): Windows save and configuration both LOCALAPPDATA/mslug1. Linux port path is not used for a Windows install.
- [containment](https://www.moddb.com/mods/resident-evil-containment/downloads/resident-evil-containment): v1.3 official ZIP author MD5 a5867f0e283824e5febf3c99c8e3203b (declared, not whole-download verified). HTTP-range ZIP directory inspection: 1748 entries. REC.exe member SHA256 c5a929b72c2bdcc7a0b0573a8fe291bce9c0f596cdef2cc196e987a3c273394d; wrapper SHA256 667ca6930da811f11c8a763c658e9ed81bef2defd658d40b1b29bd7fe2ee30b1. No game execution.
- [rebirth-manifest](https://github.com/Gemini-REbirth/RE1-Mod-SDK/wiki/Manifest-file): Mod manifest SavePath determines mod-specific destination; outer ZIP directories alone are insufficient.
- [bio-crisis](https://www.moddb.com/mods/resident-evil-bio-crisis/downloads/bio-crisis): Live official filename Bio-Crisis_1.26.rar declared MD5 22e7c0cc3e7ad237dab9051cbaf6b3d8. Cached1.2 HOW TO INSTALL.txt SHA256 9cfd56d6990456dbc41eb9dc9f774ac6f9527c80429e09d03c79d7f831026851; config.ini SHA256 77646075709708f16f9169e43c8fc05a9c655d7dd4eea9ca5f40f2fed9531687; residentevil.exe SHA256 0d8d9e2059934aadff0ff4556764a4a3a22bdd7ceddd41382a29b5714733b42a. Assets/Save Path overrides prevent blind default inheritance.
- [rtx-manual](https://www.wingcommanderrtx.com/manual/): Owned-base import; settings and saved games preserved on setup. Does not by itself prove effective campaign file roots.
- [rtx-local](https://wingcommanderrtx.com/download/Wing-Commander-RTX.zip): Licensed local package D:/Games/wing-commander-35th-anniversary-edition/wing-commander-rtx; HOWTO build2026-12-04 cockpit-3d16595a2, imports data/WC1. bin/wc1-rtx.exe strings include ../data/WC1/GAMEDAT/MODULE.000 and SAVEGAME.WLD; insufficient to bind every save writer.
- [reloaded](https://wingcomreloaded.itch.io/wingcommander1reloaded): External manual Unity edition; owned base selected by player.
- [reloaded-local](https://wingcomreloaded.itch.io/wingcommander1reloaded): Licensed local wingcommander1reloaded-windows-alpha/WCReloaded_Data/app.info: WorldRoot/WCReloaded. Static IL2CPP metadata version31 includes Wc2RemakePilotSaveFolder, IsolatedSaveFolderName, .folder.json, savegame.wc2/so1/so2. No personal saves inspected.
- [shock-cloud](https://remote-config.gog.com/components/galaxy_client/clients/49845890570543093?component_version=2.0.0): Product1633815479 build50190522612381640; enabled LOCALAPPDATA/shocktro root.
- [shock-pcgw](https://www.pcgamingwiki.com/wiki/Shock_Troopers): Windows save and config share LOCALAPPDATA/shocktro; no exact filenames established.
- [last-cloud](https://remote-config.gog.com/components/galaxy_client/clients/57009749226997393?component_version=2.0.0): Product2012333384 build57062288994412059 v1.0; cloud disabled, no locations.
- [last-store](https://www.gog.com/en/game/last_resort): SNK/Code Mystics Windows port, distinct from DotEmu and unrelated Steam games named Last Resort.
- [simons-destiny](https://batandy.itch.io/simonsdestiny): GZDoom/IPK3 project; parent authenticated admin confirms no configured installer, no feed route.

## Validation and handoff

See cloud-testing-ready-TR-A.test.js and validation-result.json. Synthetic fixtures contain invented bytes, not real saves. Tests cover filtering, restore safety snapshots and undo, edition isolation, disabled platforms and exact guards. Parent owns application and live authenticated verification. Full archives/metadata stay in TEMP; downloader helper/logs are removed from the repository.

Validation result: **6/6 tests passed; 10/10 operations passed strict schema/catalog validation.** Four real SaveData synthetic roundtrips include safety undo. Execution was on Windows with injected paths; no network or registry fixture dependency. No gameplay testing.
