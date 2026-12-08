# F5 — M–R edition save coverage

**Prepared, not applied. Source/synthetic verification only; no gameplay claim.** Nine guarded operations: three Marathon profiles, five OpenRA mod profiles, and one JGRPP inheritance guard. Public install/edition evidence is in `cloud-completion-F5-editions.public.json`; exact source hashes and platform limitations are in the companion research JSON. No inventory, pending file, main integration, DB or commit changes.

## Outcome by game

### marathon-2 — prepared-edition-specific-recipes

Editions: official, marathon-1, marathon-infinity.

Pinned engine fc4c274359088614b58c91af5daa541504cb50cf (release-20260930): cspaths_sdl.cpp uses CSIDL_PERSONAL/AlephOne on Windows and HOME/.alephone on Linux; shell.cpp appends sanitized Scenario name to Quick Saves; QuickSave.cpp writes timestamp.sgaA. Mac all-in-one build enables PREFER_APP_NAME_TO_BUNDLE_ID; localized bundle names are Marathon, Marathon 2, Marathon Infinity. Pinned data scripts establish exact scenario names.

Windows/Linux manual exports share one save directory and lack filename scenario identity: excluded. Existing Windows LocalAppData recipe was preferences-root based and is corrected. Mac uses actual native all-in-one application root. Linux located native builds only; no catalog Linux asset. Steam/Flatpak/custom roots excluded.

Sources: [https://github.com/Aleph-One-Marathon/alephone/tree/fc4c274359088614b58c91af5daa541504cb50cf](https://github.com/Aleph-One-Marathon/alephone/tree/fc4c274359088614b58c91af5daa541504cb50cf), [https://github.com/Aleph-One-Marathon/data-marathon/blob/0174c095b43a168cac2259e9c7ae17b6e5652816/Scripts/Marathon.mml](https://github.com/Aleph-One-Marathon/data-marathon/blob/0174c095b43a168cac2259e9c7ae17b6e5652816/Scripts/Marathon.mml), [https://github.com/Aleph-One-Marathon/data-marathon-2/blob/794167c7ae686a567ef70c2f1444b5f2fcd0c046/Scripts/Marathon%202.mml](https://github.com/Aleph-One-Marathon/data-marathon-2/blob/794167c7ae686a567ef70c2f1444b5f2fcd0c046/Scripts/Marathon%202.mml), [https://github.com/Aleph-One-Marathon/data-marathon-infinity/blob/13eefa8979e3a248248f9abea72771f31268bbcf/Scripts/Marathon%20Infinity.mml](https://github.com/Aleph-One-Marathon/data-marathon-infinity/blob/13eefa8979e3a248248f9abea72771f31268bbcf/Scripts/Marathon%20Infinity.mml).

### mrboom — no-durable-campaign-or-battery-save

Editions: official, retroarch, standalone (archived).

Official source 92d4edc59cfb2ee184c34bc7ebbe97eb3dbbefd2 libretro/retro.cpp returns NULL/0 for retro_get_memory_data/size. Standalone and RetroArch run the same round-based Bomberman game; core serialization supplies runtime states, not a battery/campaign payload.

Optional emulator state slots are excluded, not claimed nonexistent. Standalone archived edition is not reactivated. No settings/controls or emulator config backup.

Sources: [https://github.com/Javanaise/mrboom-libretro/blob/92d4edc59cfb2ee184c34bc7ebbe97eb3dbbefd2/libretro/retro.cpp](https://github.com/Javanaise/mrboom-libretro/blob/92d4edc59cfb2ee184c34bc7ebbe97eb3dbbefd2/libretro/retro.cpp), [https://github.com/Javanaise/mrboom-libretro/blob/92d4edc59cfb2ee184c34bc7ebbe97eb3dbbefd2/README.md](https://github.com/Javanaise/mrboom-libretro/blob/92d4edc59cfb2ee184c34bc7ebbe97eb3dbbefd2/README.md).

### old-school-runescape — provider-managed-progress

Editions: official, runelite, steam.

Actual editions are Jagex launcher, RuneLite client and Steam app 1343370. RuneLite identifies itself as a client of the same Old School RuneScape service; Jagex account linking retains character progression independent of client.

Do not copy .runelite or Jagex profiles: settings/plugin logs/auth are not canonical campaign saves. Client-only loot logs/screenshots are outside scope. No local recipe needed on any route.

Sources: [https://runelite.net/](https://runelite.net/), [https://support.runescape.com/hc/en-gb/articles/34153372787857-Jagex-Accounts-FAQ](https://support.runescape.com/hc/en-gb/articles/34153372787857-Jagex-Accounts-FAQ), [https://store.steampowered.com/app/1343370/Old_School_RuneScape/](https://store.steampowered.com/app/1343370/Old_School_RuneScape/).

### openra — prepared-Windows-mod-scoped-recipes

Editions: official, combined-arms, crystallized-nexus, tiberian-dawn-hd, ra2.

Actual edition configs identify ca, cn, cnc and rv. Their catalog-tagged mod.config selects Inq8/OpenRA ca-engine/1.09, DoGyAUT/crystallized-nexus-engine cn-20260820, pchote/OpenRA 1eb83f35d4, MustaphaTR/OpenRA 14eaaf061de8741395f25ef43d297b37a5d9a9b4. Inspected Platform.cs and GameSaveBrowserLogic.cs in all four: Support root precedence and Saves/<mod>/<version>/*.orasav agree.

Only standard Windows EngineDir equal to selected executable directory. Native Mac bundle/AppImage EngineDir versus launcher selected executable requires package-aware runtime root binding; no marketing-platform inference. Custom Engine.SupportDir must be captured by a future effective-root binding; standard profiles explicitly exclude it. Version directories preserved, never merged or relabeled.

Sources: [https://github.com/OpenRA/OpenRA/blob/b70cab2b43d831039b21528ac88f46180ae02b88/OpenRA.Game/Platform.cs](https://github.com/OpenRA/OpenRA/blob/b70cab2b43d831039b21528ac88f46180ae02b88/OpenRA.Game/Platform.cs), [https://github.com/Inq8/CAmod/blob/1.09/mod.config](https://github.com/Inq8/CAmod/blob/1.09/mod.config), [https://github.com/DoGyAUT/crystallized-nexus/blob/playtest-20260820/.modsdk/mod.config](https://github.com/DoGyAUT/crystallized-nexus/blob/playtest-20260820/.modsdk/mod.config), [https://github.com/OpenRA/TiberianDawnHD/blob/release-20250330-v4/mod.config](https://github.com/OpenRA/TiberianDawnHD/blob/release-20250330-v4/mod.config), [https://github.com/MustaphaTR/Romanovs-Vengeance/blob/playtest-20241215/mod.config](https://github.com/MustaphaTR/Romanovs-Vengeance/blob/playtest-20241215/mod.config).

### openttd — effective-config-root-capability-required; jgrpp unsafe inheritance blocked

Editions: official, jgrpp.

JGRPP jgrpp-0.74.0 fileio.cpp DeterminePaths chooses personal/save root from effective config discovery, working directory, -c/-x handling and XDG data/config split. Windows personal search uses Documents; plain directory existence is insufficient to choose where openttd.cfg was found. Existing APPDATA/OpenTTD/save inheritance is not verified for this fork. Official OpenTTD 15.3 (GitHub latest) independently has the same effective-config selection in src/fileio.cpp and Documents personal directory in win32.cpp. Launcher resolves the stable CDN dynamically; the CDN latest.yaml request returned 403 during review, so no claim that every installed runtime is 15.3.

Need actual cwd/executable/argv plus bounded config existence/discovery binding matching FioFindFullPath search order, honoring XDG_DATA_HOME/XDG_CONFIG_HOME and explicit -c semantics; select only save/**/*.sav, excluding private.cfg/secrets.cfg. Preserve existing configs/data, no guessed migration. JGRPP saves need compatible patchpack, not vanilla conversion. Official virtual parent is not independently newly verified by the existing recipe; requires the same verified runtime/config binding, not a false provider-managed claim.

Sources: [https://github.com/JGRennison/OpenTTD-patches/blob/jgrpp-0.74.0/src/fileio.cpp](https://github.com/JGRennison/OpenTTD-patches/blob/jgrpp-0.74.0/src/fileio.cpp), [https://github.com/JGRennison/OpenTTD-patches/blob/jgrpp-0.74.0/src/os/windows/win32.cpp](https://github.com/JGRennison/OpenTTD-patches/blob/jgrpp-0.74.0/src/os/windows/win32.cpp), [https://github.com/OpenTTD/OpenTTD/blob/15.3/src/fileio.cpp](https://github.com/OpenTTD/OpenTTD/blob/15.3/src/fileio.cpp), [https://github.com/OpenTTD/OpenTTD/blob/15.3/src/os/windows/win32.cpp](https://github.com/OpenTTD/OpenTTD/blob/15.3/src/os/windows/win32.cpp).

### re-volt-rvgl — safe-inheritance-with-platform-and-content-limits

Editions: official, rvgl-original, rvgl-online.

Original edition URLs equal parent Windows/Mac/Linux packages. Online Windows package is the same RVGL 23.1030a1 engine plus I/O cars/tracks/music; official download documentation and installer package lists establish a content variant, not a different save engine. Existing profile progress/time selectors therefore remain applicable.

Online edition provides only a Windows URL; native original packages remain separately verified parent routes, not proof of an online Mac/Linux package. Windows profile.ini includes inseparable profile preferences (disclosed existing policy). Native recipes omit it and require same-named profile. Launcher-managed roots/custom -prefpath/-basepath/-chdir and other content versions remain excluded. No unrelated recipe changes.

Sources: [https://re-volt.io/downloads/game](https://re-volt.io/downloads/game), [https://gitlab.com/re-volt/rvgl-installer/-/blob/master/install_rvgl.py](https://gitlab.com/re-volt/rvgl-installer/-/blob/master/install_rvgl.py), [https://re-volt.gitlab.io/rvgl-docs/](https://re-volt.gitlab.io/rvgl-docs/).

### rimworld — safe-inheritance-local-colony-only; server-authority-separate

Editions: official, rimworld-together.

Together actual install overlays Mods/Rimworld-Together on located base executable. Existing Windows *.rws colony-only filter remains valid for ordinary local exports. Hosting documentation explicitly distinguishes client LocalLow Saves from server rimworld-together/Saves; upstream README exposes separate server data volume.

Client snapshots are not authoritative shared-server recovery. Server may reject locally rolled-back progress depending SyncLocalSave policy; no server config change or account/token backup. Use matching game/DLC/mod versions. Native parent K/L additions remain separately gated; no claim multiplayer server data follows local paths.

Sources: [https://github.com/RimWorld-Together/Rimworld-Together/blob/2971a7ad6ed99f22fcb3df9613bd2b92e43e80cb/README.md](https://github.com/RimWorld-Together/Rimworld-Together/blob/2971a7ad6ed99f22fcb3df9613bd2b92e43e80cb/README.md), [https://rimworldtogether.wiki.gg/wiki/Server_Configuration](https://rimworldtogether.wiki.gg/wiki/Server_Configuration), [https://zap-hosting.com/en/help/articles/rimworld-together-managing-savegames](https://zap-hosting.com/en/help/articles/rimworld-together-managing-savegames).

### risk-of-rain-2 — I2-prepared-binding-required; no duplicate operation

Editions: official, alloyed-collective.

Reviewed I-owned cloud-completion-I2.json and I2 research. Fresh public Alloyed Collective config is Steam DLC app 2781620 requiring base app 632360, with no separate executable/profile namespace. I2 selects owned base-app remote/UserProfiles/*.xml.

Coordinate through parent integration with I2; preserve account-bound snapshot metadata and synchronous assertCurrent ownership checks. Windows Steam only, not external other stores or Unix routes. No second conflicting wave; no physical gameplay test.

Sources: [https://store.steampowered.com/app/2781620/Risk_of_Rain_2_Alloyed_Collective/](https://store.steampowered.com/app/2781620/Risk_of_Rain_2_Alloyed_Collective/), [https://store.steampowered.com/app/632360/Risk_of_Rain_2/](https://store.steampowered.com/app/632360/Risk_of_Rain_2/), [cloud-completion-I2.research.json](cloud-completion-I2.research.json), [cloud-completion-I.steam-handoff.md](cloud-completion-I.steam-handoff.md).

## Integration and validation

- F5: 14 actual SaveData filtered backup/restore fixtures (nine Marathon platform profiles and five OpenRA Windows profiles), plus root-precedence and exact guard/save-only preservation tests: **16 passed**. Tests retain unrelated campaigns, preferences and auth fixtures, check native-executable gates and preserve version directories.
- Combined F4/F5/resolver/I-managed-binding/launch-generator suite: **46 passed, zero failed**.
- Existing offline `validate-cloud-completion.ts` strict launchFixes and model validation: **37 operations passed** across F, F2, F4, F5 and H. All new set-payload notices are at most 300 characters. Notice changes did not alter guard values at that validation run; see the source-field guard correction below.
- F4 selector uses I’s `managedRetroArchSaveLaunch` integration and `driverName`; duplicate helper removed. No broad catalog wildcard can bypass the exact derived emulator filter.
- F2 BombSquad and H Hydorah notices were shortened at the user’s request; semantics and unrelated operations are unchanged.
- J inventory remains untouched. Parent can classify the fully researched provider/inheritance decisions using the JSON games array. I2 remains the single Risk of Rain 2 operation.

## Concrete remaining capabilities

OpenTTD/JGRPP needs a read-only effective config/search-path resolver using actual cwd, args, selected executable/runtime version and config presence, with source-order discovery and XDG data/config distinction. Copying the existing wrong AppData root, treating directory existence as config selection, or relabeling JGRPP data as vanilla would not solve it. No source-access blocker is claimed. The wave blocks JGRPP inheritance; the official game’s pre-existing recipe remains a separately identified correction requirement, not newly marked verified.

OpenRA Windows standard root selection is implemented by current preferExisting. Native bundle/AppImage EngineDir and custom Engine.SupportDir require authoritative runtime/package root binding before new native recipes can be selected; no guessed Unix directory is configured. Custom launches remain outside the standard Windows profile.

Marathon manual exports on Windows/Linux lack a scenario discriminator in their filename. A header-aware save filter could safely add them later; current recipes deliberately cover precise per-scenario automatic saves. Mac all-in-one roots also permit that app’s exported .sgaA saves.

RetroArch first-run archive ships only retroarch.default.cfg; the configured F4 route requires an existing complete active config and a released capability-aware launcher. Native GOG save formats remain separate.

## Source-field guard correction

All seven edition operations now guard/write only `installConfig.playbound_installer.fixes`, with expected `null` for the originally absent fixes. Before conversion, every expected/set installConfig pair was asserted identical after removing fixes, and every fixes pair was asserted identical after removing saves. Proposed fixes and both game operations are unchanged. This excludes public-response-derived `versionLabel` and all unrelated configuration from writes and guards.

Focused validation after conversion: `node --test --test-reporter=tap launcher/services/cloudCompletionF5.test.js` � **16 passed, 0 failed**. Preservation regression covers raw config without generated versionLabel, changed detectedVersion and unrelated concurrent fields. Release/pending files were not regenerated.
