# S/T edition save review

Reviewed December 7, 2026 (America/Chicago). **13 prepared guarded operations:** two Pixel Dungeon fork recipes, four conditional Windows KOTOR recipes, six provider/server opt-outs and one Open Fortress alpha campaign opt-out. Nothing applied; not gameplay tested.

## Final KOTOR contract

All four current public manual instructions explicitly require a separate edition game copy. Coverage is conditional on that manual setup: the selected executable must belong to a genuinely separate copy with an unshared Saves folder. The launcher opens the manual hand-off and does not create or certify isolation. Shared roots are unsupported and not automatically detected. The selected executable provides the root; edition metadata or snapshot IDs do not partition shared on-disk saves. No runtime-enforced isolation or automatic copy is claimed.

## shattered-pixel-dungeon/rat-king-adventure

prepared-recipe-requires-launcher. Exact catalog-matching desktop JAR root; run slots, badges, rankings, journal and bones only. Preferences and authentication excluded. Default JVM user.home required; custom -Duser.home outside scope. Linux supports unset/default or absolute nonempty XDG_DATA_HOME; explicitly empty XDG_DATA_HOME and relative values outside verified scope. Native macOS/Linux additions require next launcher release; Windows/Wine on Unix is not mapped to a native profile. Match fork and content version.

- https://github.com/TrashboxBobylev/Rat-King-Adventure/releases/tag/2.3.6
- https://github.com/TrashboxBobylev/Rat-King-Adventure/blob/e14ac82ddf2959935e82ca06e737cb81aaad36b4/desktop/src/main/java/com/zrp200/rkpd2/desktop/DesktopLauncher.java
- https://github.com/TrashboxBobylev/Rat-King-Adventure/blob/e14ac82ddf2959935e82ca06e737cb81aaad36b4/SPD-classes/src/main/java/com/watabou/utils/FileUtils.java
- https://github.com/TrashboxBobylev/Rat-King-Adventure/blob/e14ac82ddf2959935e82ca06e737cb81aaad36b4/core/src/main/java/com/zrp200/rkpd2/GamesInProgress.java
- https://github.com/TrashboxBobylev/Rat-King-Adventure/blob/e14ac82ddf2959935e82ca06e737cb81aaad36b4/core/src/main/java/com/zrp200/rkpd2/Bones.java

## shattered-pixel-dungeon/rkpd2

prepared-recipe-requires-launcher. Exact catalog-matching desktop JAR root; run slots, badges, rankings, journal and bones only. Preferences and authentication excluded. Default JVM user.home required; custom -Duser.home outside scope. Linux supports unset/default or absolute nonempty XDG_DATA_HOME; explicitly empty XDG_DATA_HOME and relative values outside verified scope. Native macOS/Linux additions require next launcher release; Windows/Wine on Unix is not mapped to a native profile. Match fork and content version. Release v3.0.0 contains matching rkpd2-3.0.1.jar; inspect that artifact, not the nonmatching INDEV asset.

- https://github.com/Zrp200/rkpd2/releases/tag/v3.0.0
- https://github.com/Zrp200/rkpd2/blob/0168bde382d5fd466f4b50094d017ee7566fcbd3/desktop/src/main/java/com/zrp200/rkpd2/desktop/DesktopLauncher.java
- https://github.com/Zrp200/rkpd2/blob/0168bde382d5fd466f4b50094d017ee7566fcbd3/SPD-classes/src/main/java/com/watabou/utils/FileUtils.java
- https://github.com/Zrp200/rkpd2/blob/0168bde382d5fd466f4b50094d017ee7566fcbd3/core/src/main/java/com/zrp200/rkpd2/GamesInProgress.java
- https://github.com/Zrp200/rkpd2/blob/0168bde382d5fd466f4b50094d017ee7566fcbd3/core/src/main/java/com/zrp200/rkpd2/Bones.java

## space-station-14/frontier-station

prepared-provider-managed-progress. Frontier bank deposits/withdrawals update player profiles through server preferences; SetProfile writes SaveCharacterSlotAsync to server database. Client launcher login/cache is not progression. Applies to the catalog SS14 launcher on Windows/macOS/Linux; hosting databases are outside client sync.

- https://github.com/new-frontiers-14/frontier-station-14/blob/e19d81b3b296b67f7f52c22639734aa00f64f372/Content.Server/_NF/Bank/BankSystem.cs
- https://github.com/new-frontiers-14/frontier-station-14/blob/e19d81b3b296b67f7f52c22639734aa00f64f372/Content.Server/Preferences/Managers/ServerPreferencesManager.cs

## star-wars-galaxies/infinity

prepared-provider-managed-progress. Official Windows Infinity launcher connects to account characters and provider backups. No local portable character save. Excludes launcher login credentials and profiles; no cross-server restore.

- https://www.swginfinity.com/faq

## star-wars-galaxies/legends

prepared-provider-managed-progress. Official Windows Legends launcher. Provider support restores deleted characters from its database; local launcher files do not own character progression. No cross-server restore or credential backup.

- https://swglegends.com/support/help/policies/account-policies
- https://swglegends.com/support/kb/faq.php?id=9

## star-wars-galaxies/restoration

prepared-provider-managed-progress. Official Windows Restoration launcher. Account/character transfers require provider database work. Local settings/auth are excluded; no cross-server restore.

- https://swgr.org/kb/can-i-change-my-account-username.6/

## star-wars-knights-of-the-old-republic-ii-the-sith-lords/tslrcm

prepared-recipe-conditional-manual-isolation. Current public manual steps explicitly require a separate KOTOR edition folder. Coverage is conditional on following that manual setup: the selected executable must belong to a genuinely separate copy whose Saves directory is not shared with the base game or another mod. The launcher hand-off does not copy or certify isolation; shared roots are unsupported and not automatically detected. The actual selected executable supplies the bounded root; only the five standard slot filenames are selected. Restore with matching game/language/mod versions. Steam cloudsaves, native Unix, Wine, VirtualStore and custom roots excluded.

- https://deadlystream.com/files/file/578-tsl-restored-content-mod/
- https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml
- https://deadlystream.com/files/file/503-kotor-savegame-editor/?changelog=0

## star-wars-knights-of-the-old-republic-ii-the-sith-lords/m4-78-enhancement-project

prepared-recipe-conditional-manual-isolation. Current public manual steps explicitly require a separate KOTOR edition folder. Coverage is conditional on following that manual setup: the selected executable must belong to a genuinely separate copy whose Saves directory is not shared with the base game or another mod. The launcher hand-off does not copy or certify isolation; shared roots are unsupported and not automatically detected. The actual selected executable supplies the bounded root; only the five standard slot filenames are selected. Restore with matching game/language/mod versions. Steam cloudsaves, native Unix, Wine, VirtualStore and custom roots excluded.

- https://deadlystream.com/files/file/277-m4-78-enhancement-project/
- https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml
- https://deadlystream.com/files/file/503-kotor-savegame-editor/?changelog=0

## star-wars-knights-of-the-old-republic/brotherhood-of-shadow

prepared-recipe-conditional-manual-isolation. Current public manual steps explicitly require a separate KOTOR edition folder. Coverage is conditional on following that manual setup: the selected executable must belong to a genuinely separate copy whose Saves directory is not shared with the base game or another mod. The launcher hand-off does not copy or certify isolation; shared roots are unsupported and not automatically detected. The actual selected executable supplies the bounded root; only the five standard slot filenames are selected. Restore with matching game/language/mod versions. Steam cloudsaves, native Unix, Wine, VirtualStore and custom roots excluded.

- https://www.nexusmods.com/kotor/mods/95?tab=description
- https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml
- https://deadlystream.com/files/file/503-kotor-savegame-editor/?changelog=0

## star-wars-knights-of-the-old-republic/k1-community-patch

prepared-recipe-conditional-manual-isolation. Current public manual steps explicitly require a separate KOTOR edition folder. Coverage is conditional on following that manual setup: the selected executable must belong to a genuinely separate copy whose Saves directory is not shared with the base game or another mod. The launcher hand-off does not copy or certify isolation; shared roots are unsupported and not automatically detected. The actual selected executable supplies the bounded root; only the five standard slot filenames are selected. Restore with matching game/language/mod versions. Steam cloudsaves, native Unix, Wine, VirtualStore and custom roots excluded.

- https://deadlystream.com/files/file/1258-kotor-1-community-patch/
- https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml
- https://deadlystream.com/files/file/503-kotor-savegame-editor/?changelog=0

## team-fortress-2/tf2-classified

prepared-provider-managed-progress. Catalog Steam app 3545060 advertises Steam Cloud, achievements and stats. Delegate this route to Steam/provider services; not a claim that durable progress does not exist or that cloud-disabled local saves are covered. No copying Steam account folders. Windows/Linux Steam route only.

- https://store.steampowered.com/app/3545060/Team_Fortress_2_Classified/

## team-fortress-2/open-fortress

prepared-no-durable-progression. Current external link is the legacy playable alpha, not the upcoming Steam release. Official FAQ describes multiplayer combat and separate cosmetics, with no TF2 cosmetic carryover. No documented resumable local campaign in this route; explicit local campaign opt-out, not a promise about upcoming narrative/progression. Windows client/Proton only; native Linux server is not client coverage.

- https://openfortress.fun/faq/

## teeworlds/ddnet

prepared-provider-managed-progress. Catalog DDNet 19.9 client on Windows/macOS/Linux: race results and /save team states are server SQL records (SaveTeam/LoadTeam). Local ddnet-saves.txt contains retrieval codes, not the authoritative save; exclude it along with passwords, rcon/timeout codes, settings, demos and ghosts. Self-hosted/offline server database administration is outside client sync.

- https://ddnet.org/server/
- https://github.com/ddnet/ddnet/blob/e5ebaeaad935abc65cf0470a1701877fa258856b/src/game/server/scoreworker.cpp

## Validation

Final tests cover ten actual SaveData platform roundtrips with safety undo, seven opt-outs, guard preservation, and an explicit shared-root diagnostic showing the manual isolation precondition is not runtime-enforced. Separate-copy fixtures preserve other edition files and unrelated preferences/auth. Source receipts and current manual-route inspection remain in JSON.
