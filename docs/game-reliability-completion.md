# Game reliability: integrated status and remaining acceptance

## December 12 — Linux package availability and 0.3.263

Launcher 0.3.263 is prepared with an availability check for distribution-managed
Linux games. It reads the configured repositories' package candidate before
offering installation or requesting administrator authorization. Missing packages
give software-manager/Locate guidance; existing installations continue to work.
It never adds repositories or changes distribution releases. Seven focused tests
cover availability, cancellation, failed probes, existing installs and installation.

This addresses a verified Unknown Horizons limitation: the current Debian stable
amd64 package index contains no package, while oldstable, testing and unstable do.
The implemented route therefore depends on the user's configured repositories.
See `catalog-reviews/unknown-horizons-linux-package-20261212.json`.
The release also includes the earlier DayZ controller preview. Release preparation
does not establish publication; Windows signing remains a separate requirement.

## December 12 — OpenHV Linux save follow-up

The standard Linux save profile was applied by guarded workflow `48977671087`,
cleared by `2ba9d6d3`, and verified in the public launcher catalog.
Released Linux 0.3.262 modules passed synthetic root-precedence, backup, restore
and undo checks after the AppImage matched its public/admin feed SHA-512.
The recipe preserves version subfolders, selects only `.orasav`, and leaves
settings, replays and other mods alone. Native gameplay and custom/portable
engine roots remain outside this evidence. See
`catalog-reviews/openhv-linux-saves-20261212.json` for rollout status.

## December 12 — controller and Windows save coverage follow-up

Public Mac and Linux feeds were verified at 0.3.262 after successful builds and
publication. Windows public/admin feeds remain 0.3.260/0.3.258 respectively.
PRs #108 and #109 are merged; XML defaults and abandoned snapshot cleanup are
released on Mac/Linux. The release-candidate notes below are historical.

DayZ now has a documented on-foot controller preview, replacing the incorrect
V/vault label and generic stance shortcuts. The original 70 starter slots now
contain 54 documented previews, five native declarations and 11 unresolved slots.
Physical gameplay and anti-cheat compatibility remain unverified. This new
preview is source-only until packaged in a later launcher release.

TripleA Windows saves were applied by guarded workflow `48975221502` and cleared
by `016c0bf1`. Fresh public per-game and launcher catalog responses match the
reviewed profile. Both distributed Windows installers were downloaded, matched to their
feed SHA-512 hashes, and their packaged save code inspected and exercised.
Four synthetic round trips covered preferred and fallback roots on both builds,
restoring selected saves and preserving settings. Current upstream release
2026-12.16.15929 confirms the standard root and file extensions. This clears
the old client-capability blocker, but does not establish in-game restore.
The existing Mac profile is preserved. See
`catalog-reviews/triplea-windows-saves-20261212.json`. PR #110 passed all checks
before merge. Post-merge checks exposed two stale installer test fixtures after
a concurrent change made selected-edition fixes an explicit argument. The fixtures
now pass that argument and also verify that absent fixes do not re-read the parent
catalog. No production installer behavior was changed by this fixture correction.

The old eight-record installation/hosting backlog below is also partly stale.
The capability-aware live install API now returns Warframe's Linux Steam route,
Unknown Horizons' Debian package route and Wings of Dawn's Linux engine plus
nine content add-ons. These were already released in 0.3.258, as recorded in
`catalog-reviews/remaining-platform-routes-20261210.md`. Unreal Tournament Linux
was applied in that wave, and its two-stage Mac implementation shipped in
0.3.259; it remains a draft, so the anonymous install API cannot independently
confirm its catalog fields. Do not count these implemented routes as missing
software. Unknown Horizons' maintained Mac package and the separately documented
hosting/runtime gates remain unresolved. Native gameplay evidence remains
separate from an implemented installation route.

## Current scope — December 12 follow-up

Launcher 0.3.262 is the next release candidate: it includes the five controller
preview follow-ups, abandoned mod-snapshot cleanup, and guarded XML first-launch
settings. Publication requires successful CI and platform builds. Windows still
needs signing credentials; no unsigned artifact should replace its public feed.

At the user's request, remaining hardware-dependent acceptance is deferred:
physical controller gameplay, native Mac runs, GPU comparison measurements,
and two-machine party/save tests. Existing evidence is retained below; deferred
checks are not counted as passes. Continue implementation and automated checks.

PR #107 merged the Tarkov and VALORANT preview corrections after all repository
checks passed. The original 70 starter slots currently contain 53 documented
previews, five native declarations and 12 unresolved entries. These profiles
still require a later launcher build; Windows signing is unavailable here.

Live catalog inspection on December 12 confirms Stardew Valley already has the
Linux save rule using the native-runtime selector and XDG_CONFIG_HOME. The old
"deferred until release" note below is stale. Public Linux 0.3.261 contains the
required resolver. No catalog write was needed, and the native-runtime guard
remains in place to avoid selecting native saves for Proton/Wine installations.
TripleA still has only its macOS save profile; Windows remains a separate gap.

Mod rollback cleanup now retires unreferenced launcher snapshots older than
seven days at single-instance startup, before installers run. It preserves all
referenced recovery copies, installed mod directories, recent nested edits,
legacy/unknown folders and linked paths. Missing or malformed state stops
cleanup. Each startup removes at most 20 folders and inspects at most 10,000
tree entries. A process-termination fixture verifies cleanup of an unpublished
snapshot without altering installed files, progress or version records.

## Current release checkpoint — December 12

PR #105 merged as `efaf91c0` after all repository checks passed on
`df63dd9c`. The scanner, controller chooser, capability-driven library actions,
eBay search, and recovery changes below are committed and integrated. Historical
"uncommitted" and "not deployed" notes describe their earlier checkpoints.
Launcher 0.3.261 shipped on both public Mac and Linux feeds, verified directly
after their builds and publication workflows. Release commit `06219285` passed
all repository checks (run `48967033364`). Windows remains at public 0.3.260:
this laptop has no configured signing credentials or code-signing certificate.
The source merge alone does not distribute the new Windows behavior.

At the 0.3.261 release cut, the original 70 controller starter slots comprised
48 documented previews,
five publisher-declared native routes, and 17 unresolved starters. Sources and
limitations are in `controller-research-audit-20261212.json`. Mappings remain
testing previews; physical controller gameplay and anti-cheat acceptance are
not established by the passing automated checks.

The separately deployed player-count audit added 59 validated providers, all
with sampled results, bringing configured coverage to 137 of 237 games. The
remaining 100 have no validated provider; unavailable data is not reported as
zero. See `catalog-reviews/player-count-audit-20261212.json`.

eBay affiliate tracking is verified live. The saved campaign was valid; the
store's affiliate-default toggle was off. Guarded workflow `48969081127` enabled
it while preserving the existing ID. Stardew Valley, Morrowind and SuperTux
launcher responses now carry tracked eBay searches; Morrowind's website link
also includes the campaign. Commit `61f933f0` fixes cache invalidation on toggle
changes and passed all repository checks (`48969061126`). Blank template and
query-parameter fields correctly use the default campaign handling.

The follow-up in PR #106 adds a manual-sourced Galactic Adventures captain
mapping, a firsthand-review-sourced Zuma's Revenge pointer preview, and a
manual-sourced Europa Universalis IV basic strategy preview after the release
cut: 51 documented previews, five native declarations, and 14 unresolved slots. These profiles are not included in released 0.3.261 artifacts.

The subsequent Tarkov follow-up corrects generic interact/crouch bindings and
adds a limited combat preview based on a 2021 firsthand settings transcription.
VALORANT also gains a PC keyboard-baseline preview for its abilities, weapons,
Spike and walk controls, preserving agent-specific settings. Current source
totals are 53 documented previews, five native declarations and 12 unresolved slots. Historical defaults require checking in the current game;
this does not establish online compatibility or physical gameplay acceptance.

Remaining acceptance includes populated store-library discovery and launch,
two-machine party correction and Join,
game-specific measured presets, graphics enable/restore, native Mac gameplay,
and complete in-game save/restore and mod rollback checks. The six longer-term
ideas remain outside the nine core improvements.

## December 12 — 100 popular games per store

The revised scope selects 100 games each for Steam, Epic and EA (300 store
slots, with overlap between stores). Utilities have been removed and replaced.
Steam and Epic retain their most-played snapshots; supplements use Steam current
players and Epic top sellers, explicitly labeled with their separate metrics.
EA's selection ranks 172 released EA-published Steam games by concurrent players
and takes 100. This is a Steam popularity proxy, not EA app telemetry or a claim
to include every retired Origin release. Counts were fetched sequentially.

The 300 selected slots contain 217 native controller declarations, 13 documented
keyboard/mouse previews and 70 generic starter layouts. Supplemental coverage is
retained, bringing the complete pack to 350 entries: 243 native, 106 mapped and
one excluded bundle. Entries are not unique games. Existing manual-sourced
Dragon Age: Origins and Mass Effect profiles still take precedence at runtime.

Documented previews now include game-specific RPG, RTS, simulation and pointer
controls. The running game's overlay shows the actual emitted keys, recipe notes
and LB shortcut layers. Pointer-only layouts avoid invented keyboard shortcuts;
shared key and mouse holds persist until their final holder releases. Recipes
remain opt-in testing previews, preserve game settings, and do not claim tested
controller hardware or online/anti-cheat compatibility.

Validation: the final full launcher suite passed 1,443 tests with zero failures
and two skips. Changed-module lint and diff checks passed. Exact ranked store
identities, deterministic regeneration, valid recipe outputs, shortcut layers,
shared mouse holds and overlay rendering are covered.

The ranked selection and profile infrastructure are implemented. The complete
profile request still needs individual binding research for the 70 starter slots
and live gameplay acceptance. Do not describe all 300 as verified profiles.
No production release or catalog/database mutation was performed.

Sources, selection methodology and recipe evidence are checked in beside the
pack. Refresh explicitly using `refresh-controller-coverage.cjs` and
`refresh-ea-popular-controller-targets.cjs`, then regenerate using
`node launcher/scripts/build-store-controller-pack.cjs`.

## Earlier checkpoint — expanded store controller pack

The deterministic pack now resolves 306 store-specific entries: 219 native
controller declarations, 80 opt-in keyboard/mouse starter layouts, and seven
excluded utility/bundle entries. These are not 306 unique games. Scope is the
100-entry Steam chart snapshot, 100-entry Epic snapshot, 76 current EA listings,
and 15 additional Origin-era releases represented for both EA and Steam.
Existing manual-sourced Dragon Age: Origins and Mass Effect profiles take
precedence over starter recipes.

Native declarations use storefront metadata and linked publisher PC sources.
Starter layouts explicitly disclose their unverified status in the launch
choice; they do not establish native capability or overwrite game settings.
Exact Steam IDs, Epic namespace/item IDs, and EA edition titles select recipes.
Imported slugs retain their custom prefix, selected editions reach capability
lookup, and Steam catalog imports retain store identity. The input host now
supports wheel events; shared key bindings release only after every holder lets
go. The existing Controls view provides the active mapping and sensitivity.

Validation: full launcher suite passed 1,437 tests with two skipped and zero
failures. Subsequent focused scanner, pack, and renderer checks passed 34 tests,
including the final Steam metadata and imported-identity changes. Changed-module
lint and diff checks passed. The Windows self-contained input host built with
.NET 6.0.428. No live gameplay or anti-cheat verification was performed.

The user's complete profile request is **not yet fulfilled**: generic starters
still need individual binding research and gameplay acceptance; the chart's
utility entries have not been backfilled to reach 100 actual Steam games; and
15 legacy releases are not an exhaustive inventory of all retired Origin games.
Do not present this pack as verified coverage of every requested game. Catalog
and production data remain unchanged. Sources and recipe decisions are checked
in beside the generated pack. Regenerate with
`node launcher/scripts/build-store-controller-pack.cjs`.

## December 12 — EA scanning and expanded controller coverage (in progress)

EA app/Origin discovery reads installed DiP manifests from standard libraries,
registry install directories, and each EA user's configured library folder.
Imports deduplicate by install path, require a contained executable, retain the
EA content ID, and launch through the EA client. XML entities, malformed manifests,
invalid protocol IDs, and missing executables are rejected. This has fixture
coverage; a live EA-client launch still needs acceptance.

The checked-in controller coverage snapshot tracks 100 Steam chart entries and
100 Epic Most Played entries. Steam's chart includes non-game software; this is
a chart snapshot, not a claim of 100 distinct games. Epic data comes from the
EGData mirror because direct collection fetching was unavailable. The explicit
refresh script retains source URLs and a retrieval date. 112 entries declare
controller support. Exact installed Steam IDs or Epic namespace/catalog-item
IDs can now supply native controller capability to library controls when curated
metadata is absent. These declarations are not verified PlayBound mappings.

Original PC Dragon Age: Origins and Mass Effect now have manual-sourced,
opt-in keyboard/mouse controller previews. They match Steam IDs or exact EA
titles plus executable identities, preserve settings, keep mutable overrides
isolated, and do not match sequels/remasters. Store-launched mapping sessions
release controls after process exit or startup timeout. Layer-switch and key
release behavior is exercised through the input engine.

The EA public PC catalog snapshot contains 76 current listings, including bundles
and upcoming releases. `refresh-ea-controller-targets.cjs` validates pagination
and preserves those titles as assessment targets, never as completed profiles.

Remaining work for the new request: extend that inventory with retired Origin
PC titles, resolve undeclared native capabilities,
author game-specific mappings for the remaining keyboard-only titles, and test
each mapping's gameplay, menus, reconnects, and relevant online compatibility.
Neither all 200 ranked entries nor all EA/Origin games have completed controller
profiles. No mappings were marked verified and no production catalog was changed.

Validation: 29 focused scanner, profile, availability, and launch-watch checks
passed; changed-file lint passed. The final full launcher run passed 1,432 tests,
skipped two, and failed the pre-existing Steam identity replacement-during-open
race test. Its focused 16-test file passed on rerun. The earlier full run exposed
two VM harness dependencies introduced by this change; both were corrected and
their nine focused checks passed. A completely green final full-suite run and
native EA gameplay acceptance remain outstanding.

Sources are recorded in `launcher/services/inputEngine/store-controller-coverage.json`
and the two profile JSON files. The official manuals are
[Dragon Age: Origins](https://eaassets-a.akamaihd.net/eahelp/manuals/dragon-age-origins-manuals_PC.pdf)
and [Mass Effect](https://eaassets-a.akamaihd.net/eahelp/manuals/mass-effect-manuals_PC_en_US.pdf).

## December 12 checkpoint and interrupted mod-update continuation

The laptop changes previously marked uncommitted below were committed and pushed
at the user's request as `683b1b45` on the game-reliability-laptop branch. No release
or catalog activation was performed.

Mod updates now prepare a uniquely named snapshot, then persist an interrupted
update record through the atomic install-state writer before changing installed
files. The previous accepted snapshot remains intact until the new record is
saved. Process termination before that save leaves the prior record/backup usable;
termination during or after the merge leaves the new recovery record available.
Successful installation replaces the interrupted marker with the normal pending
first-launch backup. Failed merges clear recovery state only after restoring the
files and persisting that result; failed persistence retains the backup for retry.

An interrupted update cannot be accepted by first-launch monitoring, launched
through the game or mod path, or replaced by another update. Existing backup
controls explain the interruption and allow restoration. Legacy snapshot paths
remain supported; new paths must name the same mod and a valid unique snapshot.
Player-edited files remain preserved for review.

Subprocess fixtures terminate the actual installer orchestration before merge,
after one file changes, and after merge but before final state persistence. A
fresh context reads the on-disk state and restores through the production rollback
control/settlement path. These prove process-restart recovery for tracked ZIP/7z
updates, not power-loss durability of all snapshot data, first-time installs,
other archive formats, or native gameplay compatibility. Termination while staging
an unpublished unique snapshot can leave an unreferenced directory. The later
startup cleanup above now retires expired, unreferenced copies conservatively.

Validation: full launcher suite passed 1,422 tests with two platform-specific
skips (`mod-interruption-final.log`). All three Electron rollback UI/IPC cases
passed, including the interrupted snapshot (`mod-interruption-smoke.log`). A
final refinement allows interrupted recovery to retry after the player resolves
conflicts; all 31 focused rollback/restart/renderer checks passed afterward,
including proof that repeated retries never overwrite an unresolved player edit.
Changed-file lint and whitespace checks passed. No live game or save data was
used by these fixtures.

## Mod interruption follow-up — December 12, uncommitted

Injected partial-copy failures reproduced corruption during both mod update
and rollback: direct overwrites left partial bytes that subsequent recovery
classified as a player edit. Copies now stage a separate file in the destination
directory and replace the installed file only after copying succeeds. Locked
destination failures preserve the current file; caught failures remove staging
files and allow recovery to retry.

Rollback also retired its backup before persisting the restored version. A
failed state write could leave a record pointing to a removed backup. Restoration
now persists state first and retains the backup on failure; success notifications
follow persistence. Cleanup failures after persistence leave the restored version
usable and log deferred cleanup. Install-state JSON is itself written and flushed
to an exclusive temporary file before replacement, so failed writes do not truncate
the prior install record.

These are file-operation and persistence failure checks, not proof of recovery
from power loss at every point in a multi-file update. A hard process termination
between snapshot promotion, merge and final state recording still needs a durable
update journal and restart acceptance. No cloud-save behavior or catalog record
was changed. This follow-up remains uncommitted at the user's request.

Validation: 1,392 launcher tests passed with two platform-specific skips;
all three Electron rollback/recovery checks passed on the final run, along
with changed-file ESLint and whitespace checks. The recovery smoke's initial
concurrent run missed its early-exit window because the failure fixture booted
another Electron runtime; it now uses a minimal native exit process for failed
attempts. The recovery production timing was not relaxed. Native Mindustry with
the reviewed Time Control revisions passed both updated and restored startup
again using the new copy behavior, exact file inventories and a separate profile.
Raw evidence: `playbound-laptop-20261212/timecontrol-native-atomic` in the local
The local validation directory; no visual gameplay or multiplayer acceptance implied.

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

No recipe was activated. The hardware-defaults writer now supports guarded,
attribute-only XML settings, with schema validation and missing-file-only writes.
Synthetic tests verify XML escaping, invalid-input rejection and preservation of
player settings. Automatic SuperTuxKart presets still need visual checks and
broader hardware evidence; those hardware-dependent checks are deferred at the
user's request. XML recipes also require a launcher release containing the writer.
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

## December 12 laptop: eBay marketplace searches (uncommitted)

Every game detail now has a Search eBay option on the website and in the launcher, including free titles and games already in a website library. The shared builder searches the curated game title plus PC game and reads the existing eBay StoreProvider affiliate campaign/template through getStoreAffiliateMap. EPN fields follow https://developer.ebay.com/api-docs/buy/static/ref-epn-link.html; search-page promotion is supported by https://partnernetwork.ebay.com/resources/create-your-affiliate-link.

Search links are separate from priced RetailOffer records and never change best-price selection, eligibility, or purchase requirements. Free titles explain that buying is optional. Marketplace copy asks buyers to check platform, edition, condition, and activation requirements; tracked links disclose commission. No per-game catalog mutation is needed.

Validation: 31 focused platform tests and two launcher renderer tests passed; platform typecheck and changed-file lint passed. No live deployment, release, commit, or push. Production affiliate-account verification remains outstanding: the laptop's existing local database configuration failed parsing in a read-only check. The implementation uses the saved account when present and does not invent a campaign ID or mark unconfigured links as affiliate links. Confirm the existing eBay campaign/template in Admin > Ecommerce > Stores before rollout.

## December 12 laptop: installed Steam/GOG discovery (uncommitted)

Add Game now checks Steam manifests for catalog titles, discovers Steam's registered custom installation location, refreshes library roots on each scan, and accepts current and legacy library indexes. A primary non-Steam URL no longer masks a separate Steam link. GOG detection reads native GOG installation keys as well as uninstall entries and accepts exact-title matches in custom folders; prefix matches can no longer confuse sequels. Windows store inventory can also import non-catalog games as local custom records. Imported Steam games launch through Steam, and custom-game removal preserves external files. Imports recheck discovered files and do not accept arbitrary renderer-supplied paths.

Removed the Pick a catalog game search/list from Add Game, retaining detected games and manual executable browsing. The result message reports actual successful additions instead of assuming every selection succeeded.

The eBay Affiliate ID input now accepts a full tracking link containing campid as well as a campaign ID. Empty template/query-param fields use the existing campid default. Unresolved short links are not treated as campaign IDs; no account identifier is invented. The existing saved account has not been read from production on this laptop.

Validation: full launcher suite 1,400 passed, two skipped; six targeted scanner tests and an additional Add Game UI regression passed. Thirty focused platform commerce tests, platform typecheck and changed-file lint passed. A read-only native inventory probe found one Steam library and no populated Steam/GOG game installs on this laptop; coverage improvement on the desktop and actual imported-game launches still need native acceptance. No installed-library records were changed by the probe. No commits, pushes, deployment, or release.

## December 12 laptop: capability-driven Library controls (uncommitted)

Fixed installed-game payloads dropping canonical isMultiplayer while forcing absent legacy multiplayer metadata to false. Library party visibility now prioritizes canonical multiplayer metadata, respects edition-specific answers, and retains feature/tag fallback when metadata is unknown. A multiplayer game no longer needs a public server browser to show Start Party. The single-edition control submits its selected edition; multiplayer-only editions can expose a party action independently of the parent.

Installed game and edition payloads expose cloudSavesSupported using the same saveLocations policy and saveContextFor context as save operations. Supported installed editions have a visible Cloud Saves control, including a header control for the selected installed edition when the edition list is collapsed. It opens the existing save/history/sync panel, preserving sign-in guidance, account binding, conflict handling and restore confirmation. The overflow label now identifies cloud saves as well as backups. No save copies or account settings are changed while rendering controls. Unknown imported games still require real multiplayer metadata and a verified save profile; importing an executable does not establish either capability.

Validation: full launcher suite 1,407 passed, two skipped (library-capabilities.log); eight focused Library-control tests passed, including selected-edition party payload and shared cloud support policy; changed-file lint and diff checks passed. Actual multiplayer sessions and cloud restore across physical devices were not run. Changes remain uncommitted and unreleased.

## December 12 laptop: Epic and broader installation discovery (uncommitted)

Add Game reads Epic Launcher .item manifests from ProgramData and the user manifest location. The recorded InstallLocation supports games on custom drives; LaunchExecutable selects the actual game executable. Missing targets, incomplete installations, separate DLC, engine/tool categories and paths escaping the installation are excluded. Epic games outside the catalog can be imported. When a catalog scan finds another executable in the same Epic install, the manifest executable and Epic launch route take precedence without adding a duplicate. Existing installed editions are included in duplicate checks.

Epic imports launch through a constructed, encoded install-path protocol URL so Epic handles authentication and its own launch arguments. This follows [Epic's protocol activation documentation](https://assets-unreal2-epic-prod-us2.s3.dualstack.us-east-1.amazonaws.com/original/4X/f/c/4/fc4342c50e1a0abf34943e019ee90bacccc62950.pdf). Arbitrary external links still cannot invoke Epic launch commands. Mod launches retain their existing route.

Catalog discovery checks exact title/recipe folder matches in common Steam, GOG, Epic, EA/Origin, Ubisoft, Battle.net, XboxGames, Amazon, Riot, Rockstar and legacy publisher directories across fixed local drives, Windows Program Files environment locations, user Games, LocalAppData Programs and itch apps. Short and Unicode titles are supported; a matching executable is still required. Folder listings are cached within each scan. Steam additionally discovers standard secondary libraries and their libraryfolders.vdf files. GOG offline goggame metadata enables non-catalog discovery without a registry entry; Windows uninstall discovery now includes the per-user 32-bit view.

These are bounded discovery paths, not an exhaustive disk crawl. Other-store folders still require a catalog match; protected Microsoft Store packages and arbitrary unregistered portable folders are not automatically imported. This does not infer multiplayer or cloud-save support for custom imports. A read-only laptop probe found one fixed drive, six existing standard roots and zero Epic manifests, so real Epic authentication/launch acceptance remains outstanding. No installed-library state was changed by that probe. No commits, pushes or release.

Validation: final full launcher suite 1,416 passed, two skipped, zero failures (epic-installation-scanner-final.log). Twenty-seven focused scanner, Epic, Add Game and mod-launch checks passed; changed-file lint passed. The initial full run exposed an unconditional Epic helper dependency in the mod-launch fixture; loading it only for Epic records resolved that regression before the successful full rerun.
## December 11 gameplay reliability follow-up

The web party panel shows the member and host builds for each reported difference. The launcher compares changes to individual version gaps when deciding whether to repaint. A mod update waits for library sync before refreshing the party and distinguishes a completed installation from an external handoff. A game build difference links to the edition when one is selected. ARMA compares the host's installed build of the selected edition and the explicitly selected mods. An ARMA server-side fixture exercises behind, ahead and matching reports. An Electron guest fixture exercises the Update button and verifies that the warning clears after the reported version changes. A live two-machine gameplay join remains outstanding.

Player-initiated ZIP/7z mod updates with tracked files now use the ownership and rollback handling used for automatic updates. Optional settings switches retain their restoration marker when a writer fails. Catalog compatibility runner preferences now reach Windows installers on Mac/Linux as well as the game launch. First-launch recipes can target known physical integrated GPUs after the target launcher channel supports the new gate. No measured presets or verified-Mac labels were assigned by this change.

The launch-recovery counter retains a repeated failure for the oldest tracked title even when the history is full. These implementation changes are local pending release. Per-title hardware measurement, native Mac runs, real-game rollback and live multiplayer joins remain separate acceptance steps.
