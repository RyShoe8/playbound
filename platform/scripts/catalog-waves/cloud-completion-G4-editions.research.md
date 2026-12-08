# G4 edition save audit

Ten guarded save-only operations are ready in `cloud-completion-G4-editions.json`. **30 synthetic tests pass:** 17 real SaveData snapshots and 34 restores, including fresh-directory restore and preservation of unrelated settings. Strict `launchFixesSchema` passes all ten operations; all notices are within 300 characters. Source-reviewed; **not gameplay tested**. No catalog apply, DB write or launcher release performed.

- **Daggerfall Online:** Windows/Mac/Linux offline SAVE slots, isolated from classic/Unity paths. Prefs, tokens and online realm account state excluded; custom DAGGER_USER_DATA unsupported.
- **Daggerfall Unity:** Windows/Mac/Linux standard Unity profile, exact vanilla save files. Portable.txt, custom save settings, historical alternate Mac roots and mod-specific extra files are outside scope.
- **Morrowind classic GOTY:** Windows actual executable marker plus Saves/*.ess. Requires non-virtualized writable installation. Wine, UAC VirtualStore and mod-manager redirects need effective-runtime ownership.
- **Morrowind Rebirth / Tamriel Rebuilt:** explicit saves:false overrides stop wrong OpenMW inheritance. These external content routes do not establish Morrowind.exe versus OpenMW or effective virtualized save root. Real blocker: bind selected engine/root and matching mod content; progression exists and is not provider-managed.
- **OpenTESArena:** pinned 0.18.0 has no implemented load/save; explicit saves:false stops DOS Arena inheritance.
- **UQM PlayBound / classic:** existing Windows profile preserved exactly; new native Mac/Linux ~/.uqm/save/uqmsave.??. Pinned 0.8 source uses uqmsave, not HD's starcon2 filename. Current routes expose Win/Mac; Linux profile requires an actual native executable.
- **UQM HD:** Beta1 Windows APPDATA/uqmhd/save/starcon2.?? only, separate from classic. No native Unix claim for the current Windows install route.
- **TripleA portable:** Windows/Mac/Linux normal user-home savedGames root; archive portability does not change save ownership. Literal HOME/Documents/triplea preferred only if it exists, else HOME/triplea. Custom save-folder/Java-home overrides excluded.
- **Valorant Epic / War Thunder Gaijin:** account/provider progression; retain no local recipe. No credential or local-settings backup masquerading as progression.
- **ET Legacy / TrueCombat Elite:** multiplayer server/session persistence; retain no local campaign recipe and exclude etkey. Dedicated-server backups are separate scope.
- **YSoccer tournament:** exact same YSoccer19 Windows package; safely inherits reviewed base profile. G2 Linux remains actual-native-only. No duplicate edition operation needed.
- **Luanti five editions:** separate six-record base+edition gated wave and current runtime contract in `docs/luanti-world-saves-contract.md`; Windows5.18.1 only. 41 targeted Luanti tests pass, including actual cloud IPC and cross-edition isolation; six-record strict schema passes. The prior routing blocker is resolved. See the Luanti contract for precise scope and remaining release/physical acceptance gates.

The research JSON contains every requested edition outcome, exact public config receipts, pinned primary source URLs and SHA-256 receipts. Principal sources: pinned Daggerfall Unity SaveLoadManager/SettingsManager and Unity project settings; Daggerfall JavaScript fileStorage/main; OpenTESArena 0.18 README; official UQM0.8 and UQMHD Beta1 source tarballs; TripleA ClientFileSystemHelper/ClientSetting; Bethesda Morrowind save support and Tamriel Rebuilt engine documentation; Riot/Gaijin account support and ET Legacy/TrueCombat official sites.

All new native Mac/Linux additions use native-runtime gating. Existing Windows recipes remain exact when inherited. The wave guards entire edition installConfig and changes only playbound_installer.fixes.saves, preserving settings, install routes and unrelated fixes. Recheck public guards at assembly, especially auto-versioned install configs. Root/default-profile limitations are intentional and disclosed, not claims of universal catalog cloud coverage.

Run `node --test platform/scripts/catalog-waves/cloud-completion-G4-editions.synthetic.test.cjs` and, from platform, `npx --no-install tsx scripts/catalog-waves/cloud-completion-G4-editions.validate.ts` (offline).
