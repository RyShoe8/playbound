# Game reliability: integrated status and remaining acceptance

## Recovery and native mod validation — December 12

The real Electron launch flow now has regression coverage for two short-lived
child processes, the recovery prompt, edition-scoped graphics disablement and
a successful retry resetting the failure counter. Telemetry reports both early
exits and the successful retry. Game settings and a preference changed while
the prompt is open survive. Process creation is substituted; these are real
child processes, not proof of a game-specific crash fix.

Mindustry 159.7 loaded Time Control after an update and after restoration of a
compatible earlier v7 revision, using a separate Windows APPDATA directory.
The production merge/snapshot/restore helpers produced exact file inventories;
both native client starts reported the mod enabled with no script errors.
An older v6 control restored its files correctly but the game rejected it as
unsupported. Rollback cannot make an incompatible mod compatible. See
[native evidence](acceptance/mindustry-timecontrol-laptop-20261212.json).
The reproducible driver is `launcher/scripts/acceptance-mindustry-mod.cjs`;
it requires Java, the game JAR, two reviewed extracted source trees and a new
output directory. In-game behavior and the complete native launcher/manual
rollback UI sequence remain unverified.

GitHub mods without release assets previously stored a mutable branch label
as their version. Source downloads now resolve and record an exact commit,
and normalize the extracted folder to the existing branch layout before
merging, preserving tracked player edits and rollback paths. Release assets
retain their release versions. This does not add branch-change polling or
guarantee that an update matches a host's older revision.

Validation: 1,367 launcher tests passed with two platform-specific skips;
all 23 Electron smoke checks passed, including graphics, rollback, party-version,
recovery, hosting, install/remove and resizing flows. Full launcher ESLint passed.
After the full suite, the source archive filename was bounded and an additional
manual source-update regression was added: all nine source/manual-update tests
passed. A downloaded immutable Time Control archive also passed extraction and
stable-root normalization; that separate revision was not executed. No catalog activation or launcher release was
performed. Cloud saves remain outside this continuation's scope.

## Party panel correction — December 12

The laptop continuation still lacked the desktop handoff's stale-warning fix.
The party panel's render signature did not include version gaps, so publishing
an updated library could leave the previous mismatch visible even after a fresh
server response. The signature now includes each gap's game/mod identity,
reported versions and behind/ahead state, plus the host's displayed name.
Completed updates release only their own button focus; actions remain retryable
if the panel is retained. Other focused party fields remain protected from polling.

The new Electron regression reproduced the stale warning before the fix. All
three cases pass afterward: matching versions clear the warning, an update past
the host retains the new mismatch, and failed library sync preserves the warning
and enables retry. Sixteen focused party tests, changed-file ESLint and whitespace
checks also pass. Install/server responses are fixtures through the real renderer
and preload/IPC bridge; real two-machine correction and Join remain unverified.
Cloud saves were left unchanged, per the continuation scope.

## Native laptop measurements — December 12

SuperTuxKart 1.5's own graphical profiler ran on the laptop's Intel HD Graphics
620 with an isolated profile and explicit data root. Evidence is recorded in
`acceptance/supertuxkart-laptop-20261212.json`. This advances native performance
research; it does not close visual gameplay, launcher-path or multiplayer acceptance.
The Windows window-capture helper failed (`SetIsBorderRequired`, `0x80004002`),
so no visual acceptance is claimed. The test processes used hidden-window startup.

Reproduce from `launcher` with
`node scripts/acceptance-stk.cjs EXE DATA_ROOT NEW_OUTPUT baseline`, then a
different output directory with `reduced`. `DATA_ROOT` contains
`data/supertuxkart.1.5`; the output's parent must already exist. The command
records executable identity, arguments, logs, exit status and profiler averages,
refuses an existing output directory, and terminates its own child after ten
minutes. Each run has a fresh settings/cache directory. Keep raw evidence local;
review paths before sharing it.

No recipe was activated: SuperTuxKart stores settings as XML, which the current
INI/JSON hardware-defaults writer cannot seed. Any automatic preset needs a
reusable, guarded XML capability plus visual checks and broader hardware evidence.
The command-line reduced-effects variant is a measurement candidate only.

## Laptop continuation — December 11

Resumed from pushed commit `8456d072` in `C:/Playbound-worktrees/game-reliability-laptop`.
The desktop handoff described local fixes absent from that commit. The laptop
now restores the following behavior:

- Party mod updates await forced library sync before refreshing the party.
  Incomplete installers and failed syncs report incomplete progress; updating
  to latest no longer claims an exact match with the host.
- The web party panel shows game/mod version differences even when everyone
  has the required files, with guidance for ahead and unordered builds.
- First-launch profiles support `integratedGpu`, requiring a known physical
  integrated primary GPU. The schema rejects contradictory GPU requirements.
  No unmeasured per-game presets have been activated.
- Failed enhancement config writes retain applied state so failed reversals
  can retry on the next launch.
- Manual ZIP/7z mod updates preserve tracked player edits and keep a previous
  version backup. Backups needing review cannot be replaced by another update.
- Windows installers on Mac/Linux receive the game's catalog runner preset.

Laptop validation: **1,360 launcher tests passed, two platform-specific tests
skipped; 39 focused platform tests passed; three Electron graphics/rollback
checks passed.** Final version-card and partial-enhancement corrections passed
all seven party-warning tests and all six enhancement tests after the full suite.
Changed launcher/platform files
passed ESLint. Manual update
tests execute actual installer orchestration with synthetic archive contents
and real filesystem backup/restore; runner tests simulate OS selection.
Full platform TypeScript checking passed with the exact npm lockfile dependencies
and a 4 GiB Node heap; all 39 focused platform tests passed again in that setup.
The initial 2 GiB compiler run exhausted its heap. The laptop's first dependency
install also resolved newer packages; those were replaced using `npm ci` before
the final passing check. No dependency manifests or lockfiles were changed.

These changes are not released. Remaining physical acceptance for the original
nine items includes two clients correcting versions and joining, measured
game-specific presets, graphics-wrapper enable/restore checks, native Mac
runner checks, real mod-update/rollback, and launch-recovery telemetry.
Automated fixtures do not close these gates. The six longer-term ideas remain
outside the original nine-item implementation scope.

Updated 2026-12-07 against the nine-item checklist in “Playbound making games run better.docx” and the integrated checkout. The capabilities below are implemented to the stated scope; **they are not all physically accepted or released**. The combined A/B/C/E cloud-save rollout applied 14 guarded records: 13 games and one OpenPrivateer edition opt-out. Fresh guards, schema and post-apply public checks passed. **DB apply succeeded in workflow [47959676227](https://github.com/RyShoe8/playbound/actions/runs/47959676227); all 14 public results freshly matched.** The new launcher changes are not yet released.

## Validation

Integration results: full platform suite **2547 passed across 385 files**; final full launcher suite **862 passed**; full Electron suite **16 passed**, plus **2 recovery checks and 2 real-IPC mod rollback checks**; TypeScript and launcher lint passed. Final targeted checks include **55 updater/save/signal tests and 21 manual rollback/controller/integration tests**. The manual rollback smoke tests exercise real restoration with synthetic files, including cancellation and preserved player edits.

Wave A also passed strict recipe schema, production wave parsing, offline model validation, fresh live guard comparison and five simulated-platform filesystem copy/restore cases. Wave E is integrated after **12 synthetic round trips through the actual SaveData implementation** and verification of its required selector in **0.3.250**. These are synthetic fixtures, not actual game saves loaded in-game. Automated and Electron results do not establish native gameplay, save loading, graphics compatibility or production deployment.

## 1. Launch health loop — integrated; physical acceptance pending

Ops reports ranked launch failures and early exits, with sub-60-second sessions as a separate signal rather than duplicate failures. Repeated qualifying failures offer reversible recovery help. Signal-exit handling and attempted-version identity are now fixed, so recovery bookkeeping uses the failed launch attempt rather than a subsequently changed installation version.

Acceptance: observe real telemetry through Ops and trigger repeated-failure help, decline/reset and edition/version isolation. Verify the chosen recovery action preserves settings. Short sessions are not proof of crashes; the current help does not automatically install an untested compatibility patch.

Evidence: `launchHealth.ts`, `launchHealthShared.ts`, `LaunchHealthCard.tsx`, `launchRecovery.js` and `launcher/main.js`.

## 2. Catalog fix actions — integrated; per-recipe acceptance pending

Allowlisted executable, argument, environment, window and config-writer actions support edition/platform scope, refresh, offline caching and explicit removal. No arbitrary scripts are required. Resize/maximize is not a universal borderless implementation.

Acceptance: exercise changed recipes on fresh/existing installs, edition overrides and offline starts. Confirm removed recipes cannot return from cached/bundled data. Stopping future application does not undo historical edits; reversal needs a corrective operation.

Evidence: [launch-fixes.md](launch-fixes.md), `launchFixes/catalogFixes.js`, config writers and `platform/src/lib/launchFixes.ts`.

## 3. Graphics wrappers — integrated and hardened; per-game acceptance pending

Optional dgVoodoo/DXVK setup validates architecture, package membership, hashes and file ownership. Link/filename protections and atomic writes preserve player-owned DLLs when disabling or replacing managed files.

Acceptance: real eligible games on intended GPU/API/platform combinations must pass enable, disable, removal, offline reuse and interrupted setup. Confirm redistribution rights and anti-cheat eligibility per recipe. Filesystem checks alone do not prove graphics compatibility.

Evidence: `launcher/services/graphicsEnhancements.js` and detail-page controls.

## 4. Tuned first launch — integrated and hardened; measured presets pending

Hardware profiles create missing INI/JSON settings only. Existing or malformed player settings remain untouched; path and exclusive-creation checks protect writes.

Acceptance: verify game-specific settings/thresholds across integrated, dedicated and unknown hardware, redirected paths, first creation and later player edits. A generic writer does not mean every game has a measured resolution/borderless/vsync preset.

Evidence: `launcher/services/hardwareDefaults.js`.

## 5. Cloud saves — 14 records applied; catalog coverage incomplete

The applied A/B/C/E rollout contains TripleA, openSEEK, OpenHV, Widelands, Factorio, Stardew Valley, Terraria, C-Dogs SDL, SuperTuxKart, RVGL and SRB2Kart operations from A/B/C, plus Privateer Gemini Gold and Hurrican game operations and an explicit OpenPrivateer edition opt-out from E. This is **13 game records plus one edition record**, not 14 newly supported games. E passed 12 actual-SaveData synthetic round trips and its 0.3.250 selector check. Fresh guards and schema checks pass. Existing fixes and platform recipes are preserved. **The scoped catalog recipes are applied; physical gameplay acceptance is still outstanding.**

[The audit](game-reliability-save-gaps.md) covers 196 base games and 156 returned edition records. Post-rollout inventory includes 69 catalog-configured games, four legacy-configured and 63 needing research. The prior audit recorded 66 and 65 respectively. Those are classifications, not restored-game counts. Provider-managed progression, explicit exclusions and edition/platform boundaries remain distinct.

Activation/release gates:

- Completed: reviewed DB apply, fresh matches for all 14 public records, and offline catalog regeneration from live. Bot commit 02867ffc cleared pending; reviewed code commit is 3a5e0a5e.
- **Stardew Valley Linux requiring new `XDG_CONFIG_HOME` support remains deferred until a compatible launcher is released.** Source implementation is not client distribution.
- TripleA Windows remains excluded from A: the captured unsigned Windows feed is 0.3.246 without its required selector; signed Windows and macOS/Linux feeds report 0.3.250. Preserve channel separation and verify actual client capability. Release-tag source/feed evidence is not a binary build attestation.
- OpenHV Linux still needs its exact root/default/precedence contract verified. Native Unknown Horizons remains research-only while the catalog uses the Windows/Wine route. Keep Lost Alpha and unverified account-sensitive roots blocked.
- Complete native play/save/close/restore/load acceptance with matching content, edition/account isolation, conflict handling, offline behavior and settings preservation. Synthetic restoration does not satisfy this gate.

See [Wave A evidence](reliability-saves-wave-A-research.json). Full-catalog cloud coverage is not complete.

## 6. Mac presets — scoped capability integrated; verified-Mac acceptance pending

Catalog runner preferences and scoped environment/arguments select installed runtimes while respecting explicit player choice. This is not a general winetricks installer or proof of Mac compatibility.

Acceptance: test each proposed game/runner/version on actual supported Mac hardware, including clean prefix, missing runner, player override and offline launch. “Verified on Mac” needs gameplay evidence. Dependency installation remains additional work where required.

Evidence: compatibility runner integration and `fixes.compatibility`.

## 7. Optional enhancements — settings-only capability integrated; binary patches deferred

Opt-in edition/platform INI/JSON switches support on/off rules and default-off behavior. This does not implement a general downloaded ASI/DLL widescreen or FPS patch installer.

Acceptance: verify each game's on/off and removal behavior, player settings preservation and online safety. Historical changes need explicit reversal rules. Binary patches require separate provenance, licensing, reversibility and anti-cheat review.

Evidence: `launcher/services/launchOptions.js` and `fixes.options`.

## 8. Mod updates and manual rollback — enhanced capability integrated; physical acceptance pending

Revision watching, guarded updates, automatic first-launch recovery and **manual rollback UI/main-process handlers are integrated**. Trusted-frame and busy-state guards protect operations. One accepted previous-version backup remains available until the next update replaces it; successful launch no longer immediately discards it. A completed rollback removes its backup. `needsReview` backups are inspection-only, not an automatic/manual overwrite path.

Bounded-memory hashing verifies files without loading large archives into memory. Ownership/path/hash checks preserve post-update player edits; unresolved backups are retained for review. This is one-version recovery, not unlimited history.

Acceptance: perform a real update, successful launch followed by manual rollback, failed launch recovery, player-edit conflict/inspection, corrupt or missing backup, low disk and restart interruption. Confirm busy/untrusted requests cannot mutate files, version metadata matches restored files, and the next update safely replaces only the accepted backup.

Evidence: `autoUpdate.js`, `modRollbackControl.js`, `renderer/modRollback.js`, preload APIs and `launcher/main.js`.

## 9. Party preflight — advisory comparison/actions integrated; multiplayer acceptance pending

Edition/mod version warnings and behind-mod Update actions integrate with config sync. Prerelease/build suffixes are not silently treated as equivalent plain dotted releases. Game-version differences direct players to the game page; ahead-of-host cases may need host action.

Acceptance: two real clients must exercise matching/behind/ahead/unknown/prerelease versions, host changes, stale/offline reporting and successful Join after correction. Updating to latest does not guarantee an exact historical host version. Universal downgrade and arbitrary settings equivalence are not claimed.

Evidence: `versionPreflight.ts`, `partyVersionGaps.js` and Friends/config-sync integration.

## Release and physical acceptance status

DB activation and all 14 fresh public comparisons succeeded; the offline catalog is regenerated from live. [Repository checks for the implementation](https://github.com/RyShoe8/playbound/actions/runs/47959676400) passed for launcher, game-host and platform, and Vercel deployment succeeded. The local platform suite passed **2547 tests**. Final full launcher testing passed **862 tests**, with **21 final manual rollback tests and two real-IPC smoke checks passed**. No release version bump or new launcher distribution is recorded.

Wait for platform CI and any remaining release checks before calling the integrated code released. Keep the new XDG_CONFIG_HOME-dependent Stardew Linux recipe deferred until a compatible launcher is distributed; preserve signed/unsigned Windows separation. Physical/native gameplay, save-load, graphics and multiplayer acceptance remain outstanding where listed above. Applied catalog configuration and passed synthetic/Electron tests do not establish those results. The larger optional ideas remain outside these nine statuses.


## December 10 install/detection corrections: staged, not released

The pending `install-platform-gaps-20261210` wave targets 20 named records with expected-value guards. Caravan SandWitch is excluded as requested. Existing editorial, saves and controller fields are preserved.

Records: Asphalt Legends, Fishing Planet, Genshin Impact, Xonotic, 0 A.D., Seven Kingdoms, YSoccer, GemRB, OpenSpades, OpenTyrian 2000, Hurry Curry, Theia, PokeMMO, Albion Online, Simon's Destiny, HoloCure, The Dark Mod, OpenArena, The Sims 4, Wolfenstein: Enemy Territory.

The shared audit now follows the actual Steam website fallback (Deponia), mobile browser launch paths (Battle Drones, Property Rush, LibreCorsa), and explicit managed DOSBox/RetroArch packages (Arena, 1942, Skylance). Configuration checks do not establish physical gameplay acceptance.

Launcher fixes cover portable archives behind installer recipes, platform-specific filenames behind numeric download endpoints, and the Dark Mod updater through a configured Mac compatibility runner. Game/edition payloads and admin fields preserve the new filenames. HoloCure/Linux and Dark Mod/Mac require an installed compatibility runner; they are not native releases.

Release order: ship the matching launcher before applying dependent catalog recipes through the guarded workflow. Nothing in this wave has been applied to production yet. Validation: 1,314 launcher tests, 29 focused platform tests, platform typecheck, changed-library lint, offline 20-record wave validation and diff checks passed.

Remaining real gaps:
- Hedgewars/Linux, SRB2Kart/Linux and OpenSpades/Linux need package-manager or source-build installation support. SRB2Kart's Linux asset ZIP is not a runnable game.
- Unknown Horizons needs its Linux engine/dependency workflow and has no matching modern Mac package. Do not substitute its older Mac release silently.
- OpenArena/Mac needs a modern executable, not the obsolete original Mac binary.
- Warframe/Linux needs store/compatibility installation support. Wings of Dawn/Linux needs FreeSpace Open/Knossos integration. Unreal Tournament native installers need a multi-stage assets/application workflow.
- ANEURISM authentication/network startup exists, but customer runtime identity/filesystem isolation remains a hosting gate. Its stale owner-ID explanation was corrected without enabling multi-customer hosting.
- Risk of Rain 2 needs a usable server package and hosting acceptance. Starbound and Stardew Valley need licensed files and their documented hosting acceptance checks.

Theia's full English RAR and executable, Simon's Destiny's IPK3, Albion's Linux binary, OpenTyrian native archives and OpenSpades' Mac app were statically inspected. Some upstream TLS/download checks were unavailable; certificate validation was never disabled. Native clean-install/gameplay checks remain unverified.

Release split: 15 catalog records remain in the guarded pending wave for this push. Five launcher-dependent records (Albion, PokeMMO, Dark Mod, ET Legacy and GemRB) are preserved in `docs/catalog-reviews/install-platform-gaps-launcher-dependent.json`; activate them only after the matching launcher is distributed.


December 10 follow-up: OpenArena's complete community Mac bundle was statically verified (openarena.ub is x86_64 Mach-O; all baseoa PK3 data is present). The pending wave adds it; Apple Silicon uses Rosetta. This supersedes the earlier missing-modern-Mac-package note, but is not a physical gameplay test.

The Unix executable picker now excludes shared libraries (including versioned .so files), data archives and WAD/PK3 assets. Four Linux/Mac regression cases pass; full launcher suite: 1,318 passing tests.

The first wave was stopped by a stale Simon's Destiny guard, then revised to exact changed fields while preserving current installer metadata. The retry applied earlier records but stopped at HoloCure because embedded object key order differed between the manifest and Mongo's BSON equality query. The write guard now uses the exact preflight-approved stored object snapshot, retaining concurrent-edit protection. Seven catalog-wave guard tests pass. The idempotent retry keeps already-applied records and finishes remaining targets through the same guarded workflow.

Final picker follow-up: Finder resource forks are excluded, Linux dedicated-server binaries are demoted below clients, and all 1,320 launcher tests pass. A new recipe whose parent is explicitly null must be inserted as one guarded object (The Sims 4); existing recipes use exact changed fields. Theia already applied and its retry compares only the explicitly written fields.

## December 10 follow-up release 0.3.256

The earlier 15-record install-platform wave applied successfully. Five additional records are prepared separately: Albion Linux, PokeMMO Mac, GemRB Mac/Linux, Enemy Territory Mac/Linux/ARM64, and The Dark Mod Mac via a configured compatibility runner. The five-record pending wave passed offline schema validation. Do not activate it until 0.3.256 is available on both Mac and Linux public update feeds.

Two further launcher defects were verified while checking the actual upstream packages: a fuzzy `etl` hint could select the dedicated-server executable, and SourceForge can return HTTP 200 HTML containing a fresh mirror redirect instead of the archive. Exact executable names now take precedence. SourceForge HTML handling is bounded to 256 KiB, accepts only official HTTPS download mirrors, preserves the exact requested file path, and uses the existing redirect limit and download allowlist. It does not persist expiring mirror tokens. The real GemRB download-page fixture resolves to the correct AppImage; the complete launcher suite passes 1,326 tests.

These changes do not establish native gameplay acceptance. GemRB still requires original game data; PokeMMO still requires user-supplied supported ROM data. The Dark Mod Mac route requires an installed compatibility runner. No Windows signed release is published by this work.

The remaining 11 records are not resolved: Hedgewars, SRB2Kart and OpenSpades Linux need a complete package-manager lifecycle; Unknown Horizons needs engine/dependency handling and an appropriate Mac build; Warframe needs a Linux Steam/compatibility handoff; Wings of Dawn needs FreeSpace Open/Knossos integration; Unreal Tournament needs separate application and game-data installation. ANEURISM customer hosting remains gated on runtime identity/filesystem isolation. Risk of Rain 2 has no usable server package verified; Starbound and Stardew need licensed files and hosting validation. Do not clear these status warnings based solely on a URL or a configuration flag.

Release outcome: Mac and Linux public feeds now both serve 0.3.256. The five-record wave was committed as b2284175, applied successfully by workflow 48683783222, and cleared by bot commit 9f836372. Fresh public launcher-catalog reads confirm Albion's Linux archive, Dark Mod's Mac updater, and Enemy Territory's native platform downloads and client hint. GemRB/PokeMMO remain watchlist entries and therefore are absent from the anonymous published catalog; their guarded writes succeeded in the same workflow. All three repository checks for the activation passed (48683783231). The 11 other gaps above remain open; no physical gameplay or new dedicated-hosting acceptance is claimed.

## December 10 Linux package integration

Launcher 0.3.257 adds an exact Flathub-reference route for Linux, selected through the existing per-platform `urlLinux` field. The reviewed three-record draft is `docs/catalog-reviews/linux-flatpak-routes-20261210.json`: Hedgewars, SRB2Kart and OpenSpades. Activate only after the matching Linux launcher is public.

Verified all three upstream `.flatpakref` responses name the intended stable application and official Flathub repository. Source manifests: https://github.com/flathub/org.hedgewars.Hedgewars, https://github.com/flathub/org.srb2.SRB2Kart, https://github.com/flathub/jp.yvt.OpenSpades. SRB2Kart uses v1.6 plus its official assets; OpenSpades uses v0.1.3 plus its upstream resource package. Package-manager installation is used rather than attempting to run the source/assets archives.

PlayBound checks for Flatpak before starting each Flatpak game installation. Missing Flatpak opens the existing branded setup dialog with a component card and official distribution setup guide. The queued install resumes only after the player selects Check and continue and the executable check succeeds. Cancelling stops the install; existing Flatpak installations skip setup. This guided prerequisite flow requires a launcher build after 0.3.257; it does not automatically run privileged distribution package commands. PlayBound installs games without sudo into user storage, verifies the installed app, and registers a launch wrapper that forwards game/party arguments without shell expansion. Existing user/system packages are adopted, not owned or uninstalled by PlayBound. Owned removals preserve application data and shared runtimes; another registered edition retains the package. Failed removal retains the launcher entry. Flatpak/its software center manages package updates; archive auto-update skips these installs.

SRB2Kart's filtered cloud-save rule is mapped to the package's declared persisted directory, separate from any native install. Only explicit Linux save rules and known sandbox roots are mapped; ambiguous/custom home settings disable this mapping instead of restoring to the wrong copy. No save data is migrated or deleted. Native full-game graphical/controller/party acceptance has not been performed. Linux CI exercises the actual generated launch wrapper and argument forwarding; mocked package-manager tests cover lifecycle and failures.

Rollout completed: implementation 5fb04e90 passed all repository checks; Linux build 48689027145 also passed the native wrapper test. Both public desktop feeds now serve 0.3.257. Catalog wave daeb4a22 applied all three exact Linux URL changes successfully (48689724285) and was cleared by 7b0548dc; activation repository checks 48689724451 passed. Fresh per-game install endpoints confirm Hedgewars and SRB2Kart's Flathub routes. OpenSpades remains Watchlist and is intentionally absent from the anonymous catalog. Local regression suite: 1,334 passed, one Linux-only test deferred locally and passed in Linux CI; 20 platform install-audit tests passed. No physical gameplay/controller test is claimed.

Eight original records remain open: Unknown Horizons, Warframe, Wings of Dawn, Unreal Tournament, ANEURISM IV customer isolation, Risk of Rain 2 hosting, Starbound hosting, and Stardew Valley hosting. Unknown Horizons' available Flatpak repo is archived and its manifest still uses runtime 21.08; it was not enabled as a maintained route. The other remaining requirements above are unchanged.
